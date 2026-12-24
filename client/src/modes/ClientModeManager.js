import { CITY_CONFIG, GAME_MODES } from '../shared/Constants.js';

/**
 * Unified match rules for both offline (bot) and online matches across
 * point_to_point, last_car_standing, checkpoint_chaos, and destruction_rush.
 */
export class ClientModeManager {
  constructor() {
    this.modeId = 'point_to_point';
    this.elapsed = 0;
    this.roundTime = CITY_CONFIG.defaultRoundTime;
    this.finished = false;
    this.winnerId = null;
    this.finishOrder = [];
    this._finishedSet = new Set();
    this.graceCountdown = null;

    // Destination / checkpoint target
    this.target = { x: 0, z: -260, radius: 18 };
    this.checkpoints = [];
    this.checkpointIndex = 0;

    // Shrinking zone for last_car_standing
    this.zone = {
      active: false,
      x: 0,
      z: 0,
      radius: CITY_CONFIG.worldHalfSize,
      minRadius: 36,
      shrinkSpeed: 4.5
    };
  }

  /**
   * Initializes mode rules for a new match.
   * @param {string} modeId
   * @param {{ target?: {x:number,z:number}, roundTime?: number }} [opts={}]
   */
  start(modeId = 'point_to_point', opts = {}) {
    this.modeId = GAME_MODES[modeId] ? modeId : 'point_to_point';
    this.elapsed = 0;
    this.roundTime = opts.roundTime || (this.modeId === 'checkpoint_chaos' ? 120 : 150);
    this.finished = false;
    this.winnerId = null;
    this.finishOrder = [];
    this._finishedSet = new Set();
    this.graceCountdown = null;
    this.checkpointIndex = 0;

    const half = CITY_CONFIG.worldHalfSize - 60;
    const cell = CITY_CONFIG.blockSize + CITY_CONFIG.roadWidth; // 144m
    const roadAt = (idx) => -CITY_CONFIG.worldHalfSize + idx * cell;
    if (opts.target) {
      this.target = { x: opts.target.x, z: opts.target.z, radius: 24 };
    } else {
      const candidates = [
        { x: roadAt(9), z: roadAt(9) },
        { x: roadAt(1), z: roadAt(9) },
        { x: roadAt(9), z: roadAt(1) },
        { x: roadAt(1), z: roadAt(1) },
      ];
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      this.target = { x: pick.x, z: pick.z, radius: 24 };
    }

    this.checkpoints = [];
    if (this.modeId === 'checkpoint_chaos') {
      this.checkpoints = [
        { x: roadAt(5), z: roadAt(4) },
        { x: roadAt(7), z: roadAt(4) },
        { x: roadAt(7), z: roadAt(7) },
        { x: roadAt(3), z: roadAt(7) },
        { x: roadAt(3), z: roadAt(4) },
        { x: roadAt(5), z: roadAt(6) },
      ];
      this.target = { ...this.checkpoints[0], radius: 24 };
    }

    this.zone = {
      active: this.modeId === 'last_car_standing',
      x: 0,
      z: 0,
      radius: CITY_CONFIG.worldHalfSize * 1.05,
      minRadius: 36,
      shrinkSpeed: (CITY_CONFIG.worldHalfSize * 1.05 - 36) / Math.max(40, this.roundTime * 0.85)
    };
  }

  /**
   * Advances mode timers, shrinking zone, and checks win conditions.
   * @param {number} dt
   * @param {Array<object>} entities
   * @returns {{ ended: boolean, winnerId: string|null, reason: string|null, checkpointHit: object|null }}
   */
  update(dt, entities) {
    if (this.finished) {
      return { ended: true, winnerId: this.winnerId, reason: 'finished', checkpointHit: null };
    }

    this.elapsed += dt;
    let checkpointHit = null;

    if (this.zone.active) {
      this.zone.radius = Math.max(this.zone.minRadius, this.zone.radius - this.zone.shrinkSpeed * dt);
      for (const e of entities) {
        if (!e.alive) continue;
        const d = Math.hypot(e.x - this.zone.x, e.z - this.zone.z);
        if (d > this.zone.radius) {
          e.hp = Math.max(0, e.hp - 12 * dt);
          if (e.hp <= 0) e.alive = false;
        }
      }
    }

    if (this.modeId === 'point_to_point') {
      const placementBonuses = [1000, 700, 500, 350, 250, 150];
      for (const e of entities) {
        if (!e.alive || this._finishedSet.has(e.id)) continue;
        if (Math.hypot(e.x - this.target.x, e.z - this.target.z) <= this.target.radius) {
          this._finishedSet.add(e.id);
          const rank = this.finishOrder.length + 1;
          const bonus = placementBonuses[rank - 1] ?? 100;
          e.score = (e.score || 0) + bonus;
          e.finishRank = rank;
          e.finishTime = this.elapsed;
          this.finishOrder.push({ id: e.id, rank, time: this.elapsed });
          if (rank === 1) {
            this.winnerId = e.id;
          }
          // End immediately when the local player reaches the destination
          if (e.isLocal) {
            this.finished = true;
            return { ended: true, winnerId: this.winnerId, reason: 'destination', checkpointHit: null, finishOrder: this.finishOrder };
          }
        }
      }
      // Do NOT end early for bots arriving first — wait until local player finishes (or round timer runs out).
    } else if (this.modeId === 'checkpoint_chaos') {
      for (const e of entities) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - this.target.x, e.z - this.target.z) <= this.target.radius) {
          e.score = (e.score || 0) + 100;
          e.checkpoints = (e.checkpoints || 0) + 1;
          if (e.isLocal) {
            checkpointHit = { ...this.target };
          }
          this.checkpointIndex = (this.checkpointIndex + 1) % this.checkpoints.length;
          this.target = { ...this.checkpoints[this.checkpointIndex], radius: 18 };
          break;
        }
      }
    }

    const alive = entities.filter((e) => e.alive);
    if (this.modeId === 'last_car_standing' && entities.length > 1 && alive.length <= 1) {
      this.finished = true;
      this.winnerId = alive[0]?.id || null;
      return { ended: true, winnerId: this.winnerId, reason: 'last_standing', checkpointHit };
    }

    if (this.elapsed >= this.roundTime) {
      const sorted = [...entities].sort((a, b) => (b.score || 0) - (a.score || 0));
      this.finished = true;
      this.winnerId = this.winnerId || sorted[0]?.id || null;
      return { ended: true, winnerId: this.winnerId, reason: this.finishOrder.length > 0 ? 'destination' : 'time_up', checkpointHit, finishOrder: this.finishOrder };
    }

    return { ended: false, winnerId: null, reason: null, checkpointHit };
  }

  /**
   * Remaining round time in seconds.
   * @returns {number}
   */
  getTimeLeft() {
    return Math.max(0, this.roundTime - this.elapsed);
  }

  /**
   * Distance from a position to the current objective.
   * @param {number} x
   * @param {number} z
   * @returns {number}
   */
  getDistanceToTarget(x, z) {
    return Math.hypot(x - this.target.x, z - this.target.z);
  }

  /**
   * Computes sorted leaderboard rows for display.
   * @param {Array<object>} entities
   * @returns {Array<object>}
   */
  getLeaderboard(entities) {
    return [...entities]
      .sort((a, b) => {
        if (this.winnerId) {
          if (a.id === this.winnerId) return -1;
          if (b.id === this.winnerId) return 1;
        }
        if (this.modeId === 'last_car_standing') {
          if (a.alive !== b.alive) return a.alive ? -1 : 1;
          const ak = a.kills || 0;
          const bk = b.kills || 0;
          if (bk !== ak) return bk - ak;
        }
        if (this.modeId === 'point_to_point') {
          const af = a.finishRank || Infinity;
          const bf = b.finishRank || Infinity;
          if (af !== bf) return af - bf;
          if (a.alive !== b.alive) return a.alive ? -1 : 1;
          const da = this.getDistanceToTarget(a.x, a.z);
          const db = this.getDistanceToTarget(b.x, b.z);
          return da - db;
        }
        const ds = (b.score || 0) - (a.score || 0);
        if (ds !== 0) return ds;
        return (b.kills || 0) - (a.kills || 0);
      })
      .map((e, i) => ({
        rank: i + 1,
        id: e.id,
        name: e.name || 'Bot',
        score: Math.round(e.score || 0),
        kills: e.kills || 0,
        alive: !!e.alive,
        isLocal: !!e.isLocal
      }));
  }
}
