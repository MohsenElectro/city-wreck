import { CAR_FLAGS, CITY_CONFIG, GAME_MODES } from '../shared/Constants.js';

/**
 * Manages game-mode-specific objectives, hazard zones, and win checks.
 */
export class ModeController {
  /**
   * @param {string} mode
   */
  constructor(mode = GAME_MODES.LAST_CAR_STANDING) {
    this.mode = Object.values(GAME_MODES).includes(mode) ? mode : GAME_MODES.LAST_CAR_STANDING;
    this.halfWorld = CITY_CONFIG.worldSize / 2;
    this.elapsedSec = 0;
    this.durationSec = this.mode === GAME_MODES.DESTRUCTION_RUSH ? 180 : 300;

    // Shrinking hazard zone for LAST_CAR_STANDING
    this.zoneCenterX = 0;
    this.zoneCenterZ = 0;
    this.zoneRadius = this.halfWorld * 0.98;
    this.minZoneRadius = 90;

    // Checkpoints / Finish line for racing modes
    this.checkpoints = this._generateCheckpoints();
    this.finishPoint = this.checkpoints[this.checkpoints.length - 1];
    this.finishOrder = [];
    this._finishedSet = new Set();
    this.firstFinisherId = null;
  }

  /**
   * Reset mode state for a new match.
   * @param {string} [mode]
   */
  reset(mode) {
    if (mode && Object.values(GAME_MODES).includes(mode)) {
      this.mode = mode;
    }
    this.elapsedSec = 0;
    this.durationSec = this.mode === GAME_MODES.DESTRUCTION_RUSH ? 180 : 300;
    this.zoneRadius = this.halfWorld * 0.98;
    this.checkpoints = this._generateCheckpoints();
    this.finishPoint = this.checkpoints[this.checkpoints.length - 1];
    this.finishOrder = [];
    this._finishedSet = new Set();
    this.firstFinisherId = null;
  }

  /**
   * Generate road-aligned checkpoints across the 10x10 city grid.
   * @returns {Array<{x: number, z: number, radius: number}>}
   */
  _generateCheckpoints() {
    const stride = CITY_CONFIG.blockSize + CITY_CONFIG.roadWidth;
    const pts = [
      { x: -stride * 2, z: -stride * 2, radius: 26 },
      { x: stride * 2, z: -stride * 2, radius: 26 },
      { x: stride * 2, z: stride * 2, radius: 26 },
      { x: -stride * 2, z: stride * 2, radius: 26 },
      { x: stride * 3, z: stride * 3, radius: 30 },
    ];
    return pts;
  }

  /**
   * Advance mode timers and apply hazard zone damage if applicable.
   * @param {number} dt
   * @param {Iterable<Object>} players
   * @returns {{ ended: boolean, reason: string|null, winnerId: string|null }}
   */
  update(dt, players) {
    this.elapsedSec += dt;

    if (this.mode === GAME_MODES.LAST_CAR_STANDING) {
      const shrinkRate = 6.5;
      this.zoneRadius = Math.max(this.minZoneRadius, this.zoneRadius - shrinkRate * dt);
      const rSq = this.zoneRadius * this.zoneRadius;

      let aliveCount = 0;
      let lastAliveId = null;
      let totalCount = 0;

      for (const p of players) {
        totalCount += 1;
        if (p.flags & CAR_FLAGS.WRECKED) continue;

        const dx = p.x - this.zoneCenterX;
        const dz = p.z - this.zoneCenterZ;
        if (dx * dx + dz * dz > rSq) {
          p.hp = Math.max(0, p.hp - 12 * dt);
          if (p.hp <= 0) {
            p.hp = 0;
            p.speed = 0;
            p.flags |= CAR_FLAGS.WRECKED;
            continue;
          }
        }
        aliveCount += 1;
        lastAliveId = p.id;
      }

      if (totalCount > 1 && aliveCount <= 1) {
        return { ended: true, reason: 'last_car_standing', winnerId: lastAliveId };
      }
      if (totalCount === 1 && aliveCount === 0) {
        return { ended: true, reason: 'wrecked', winnerId: null };
      }
    }

    if (this.elapsedSec >= this.durationSec) {
      const winner = this._getTopScorer(players);
      return { ended: true, reason: 'time_limit', winnerId: winner ? winner.id : null };
    }

    return { ended: false, reason: null, winnerId: null };
  }

  /**
   * Handle a player reaching an objective/checkpoint.
   * @param {Object} player
   * @param {number} [objectiveIdx]
   * @returns {{ accepted: boolean, won: boolean, checkpointIdx: number }}
   */
  handleReachObjective(player, objectiveIdx) {
    if (!player || (player.flags & CAR_FLAGS.WRECKED)) {
      return { accepted: false, won: false, checkpointIdx: player ? player.checkpointIdx : 0 };
    }

    if (this.mode === GAME_MODES.POINT_TO_POINT) {
      if (this._finishedSet.has(player.id)) {
        return { accepted: false, won: false, checkpointIdx: player.checkpointIdx };
      }
      const dx = player.x - this.finishPoint.x;
      const dz = player.z - this.finishPoint.z;
      if (dx * dx + dz * dz <= (this.finishPoint.radius + 18) ** 2) {
        this._finishedSet.add(player.id);
        const rank = this.finishOrder.length + 1;
        const bonuses = [1000, 700, 500, 350, 250, 150];
        player.score += bonuses[rank - 1] ?? 100;
        this.finishOrder.push({ id: player.id, rank, time: this.elapsedSec });
        if (rank === 1) {
          this.firstFinisherId = player.id;
          // Give remaining racers 20 seconds to cross the finish line
          this.durationSec = Math.min(this.durationSec, this.elapsedSec + 20);
        }
        return { accepted: true, won: false, rank, checkpointIdx: this.checkpoints.length };
      }
      return { accepted: false, won: false, checkpointIdx: player.checkpointIdx };
    }

    if (this.mode === GAME_MODES.CHECKPOINT_CHAOS) {
      const targetIdx = typeof objectiveIdx === 'number' ? objectiveIdx : player.checkpointIdx;
      if (targetIdx !== player.checkpointIdx) {
        return { accepted: false, won: false, checkpointIdx: player.checkpointIdx };
      }
      const cp = this.checkpoints[targetIdx];
      if (!cp) return { accepted: false, won: false, checkpointIdx: player.checkpointIdx };
      const dx = player.x - cp.x;
      const dz = player.z - cp.z;
      if (dx * dx + dz * dz <= (cp.radius + 18) ** 2) {
        player.checkpointIdx += 1;
        player.score += 300;
        const won = player.checkpointIdx >= this.checkpoints.length;
        if (won) player.score += 700;
        return { accepted: true, won, checkpointIdx: player.checkpointIdx };
      }
    }

    return { accepted: false, won: false, checkpointIdx: player.checkpointIdx };
  }

  /**
   * Public metadata sent to clients in room updates / snapshots.
   * @returns {Object}
   */
  getStatePayload() {
    return {
      mode: this.mode,
      elapsedSec: Math.round(this.elapsedSec),
      remainingSec: Math.max(0, Math.round(this.durationSec - this.elapsedSec)),
      zoneRadius: Math.round(this.zoneRadius),
      zoneCenter: [this.zoneCenterX, this.zoneCenterZ],
      checkpointCount: this.checkpoints.length,
      finishPoint: this.finishPoint,
    };
  }

  /**
   * @param {Iterable<Object>} players
   * @returns {Object|null}
   */
  _getTopScorer(players) {
    let best = null;
    for (const p of players) {
      if (!best || p.score > best.score || (p.score === best.score && p.takedowns > best.takedowns)) {
        best = p;
      }
    }
    return best;
  }
}
