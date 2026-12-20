import { DriftCombo } from '../shared/DriftCombo.js';
import {
  CAR_FLAGS,
  CITY_CONFIG,
  GAME_MODES,
  NETWORK_CONFIG,
  ROOM_STATES,
  SERVER_MSG,
  THEMES,
  VEHICLE_IDS,
  VEHICLE_SPECS,
  clamp,
  getAdaptiveTickRate,
} from '../shared/Constants.js';
import { SpatialHashGrid } from '../spatial/SpatialHashGrid.js';
import { ModeController } from '../modes/ModeController.js';

/**
 * Single multiplayer room managing lobby, countdown, active simulation,
 * adaptive tick rate, AOI snapshots, optional AI bots, and match end.
 */
export class GameRoom {
  /**
   * @param {Object} options
   * @param {string} options.code
   * @param {string} options.hostId
   * @param {string} [options.name]
   * @param {string} [options.mode]
   * @param {string} [options.theme]
   * @param {number} [options.capacity]
   * @param {boolean} [options.isPublic]
   * @param {boolean} [options.fillBots]
   * @param {import('../storage/LeaderboardStore.js').LeaderboardStore} [options.leaderboard]
   * @param {Function} [options.onEmpty]
   */
  constructor(options) {
    this.code = options.code;
    this.hostId = options.hostId;
    this.name = (options.name || `Arena ${options.code}`).slice(0, 32);
    this.mode = Object.values(GAME_MODES).includes(options.mode)
      ? options.mode
      : GAME_MODES.LAST_CAR_STANDING;
    this.theme = Object.values(THEMES).includes(options.theme)
      ? options.theme
      : THEMES.NEON_NIGHT;
    this.capacity = clamp(
      Number(options.capacity) || NETWORK_CONFIG.defaultCapacity,
      NETWORK_CONFIG.minCapacity,
      NETWORK_CONFIG.maxCapacity
    );
    this.isPublic = options.isPublic !== false;
    this.fillBots = Boolean(options.fillBots);
    this.leaderboard = options.leaderboard || null;
    this.onEmpty = options.onEmpty || null;

    this.state = ROOM_STATES.LOBBY;
    this.createdAt = Date.now();
    this.countdownRemaining = 0;

    /** @type {Map<string, Object>} */
    this.players = new Map();
    /** @type {Map<string, import('ws').WebSocket>} */
    this.sockets = new Map();

    this.spatialGrid = new SpatialHashGrid(140);
    this.modeController = new ModeController(this.mode);

    /** @type {NodeJS.Timeout|null} */
    this._tickTimer = null;
    /** @type {NodeJS.Timeout|null} */
    this._countdownTimer = null;
    this._lastTickAt = 0;
    this._lastRadarAt = 0;
    this._currentTickHz = 20;
    this._botCounter = 0;
    this._destroyed = false;
  }

  /**
   * Number of human players currently in the room.
   * @returns {number}
   */
  get humanCount() {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) count += 1;
    }
    return count;
  }

  /**
   * Add a human player to the room.
   * @param {string} id
   * @param {import('ws').WebSocket} ws
   * @param {Object} profile
   * @returns {Object}
   */
  addPlayer(id, ws, profile = {}) {
    const vehicleId = Object.values(VEHICLE_IDS).includes(profile.vehicleId)
      ? profile.vehicleId
      : VEHICLE_IDS.BRUISER;
    const spec = VEHICLE_SPECS[vehicleId];
    const spawn = this._pickSpawnPosition(this.players.size);

    const player = {
      id,
      name: String(profile.name || 'Driver').trim().slice(0, 20) || 'Driver',
      vehicleId,
      isBot: false,
      ready: id === this.hostId,
      x: spawn.x,
      y: 0,
      z: spawn.z,
      rotY: spawn.rotY,
      speed: 0,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      flags: CAR_FLAGS.NONE,
      score: 0,
      takedowns: 0,
      checkpointIdx: 0,
      lastHitBy: null,
      throttle: 0,
      steer: 0,
      lastInputAt: Date.now(),
    };

    this.players.set(id, player);
    this.sockets.set(id, ws);
    this._send(ws, SERVER_MSG.ROOM_JOINED, {
      playerId: id,
      room: this.getSummary(),
      players: this.getPlayerList(),
      modeState: this.modeController.getStatePayload(),
    });
    this.broadcastRoomUpdate();
    return player;
  }

  /**
   * Remove a player from the room and handle host transfer or cleanup.
   * @param {string} id
   */
  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;

    this.players.delete(id);
    this.sockets.delete(id);
    this.spatialGrid.remove(player);

    if (this.humanCount === 0) {
      this.destroy();
      if (this.onEmpty) this.onEmpty(this.code);
      return;
    }

    if (this.hostId === id) {
      for (const p of this.players.values()) {
        if (!p.isBot) {
          this.hostId = p.id;
          p.ready = true;
          break;
        }
      }
    }

    this.broadcastRoomUpdate();
  }

  /**
   * Toggle a player's ready state.
   * @param {string} id
   * @param {boolean} ready
   */
  setPlayerReady(id, ready) {
    const player = this.players.get(id);
    if (!player || this.state !== ROOM_STATES.LOBBY) return;
    player.ready = Boolean(ready);
    this.broadcastRoomUpdate();
  }

  /**
   * Start countdown if requested by the host in LOBBY state.
   * @param {string} requesterId
   * @returns {{ ok: boolean, error?: string }}
   */
  startMatch(requesterId) {
    if (requesterId !== this.hostId) {
      return { ok: false, error: 'Only the host can start the match.' };
    }
    if (this.state !== ROOM_STATES.LOBBY && this.state !== ROOM_STATES.FINISHED) {
      return { ok: false, error: 'Match already in progress.' };
    }

    this._resetEntitiesForMatch();
    if (this.fillBots) {
      this._populateBots();
    }

    this.state = ROOM_STATES.COUNTDOWN;
    this.countdownRemaining = NETWORK_CONFIG.countdownSeconds;
    this.modeController.reset(this.mode);
    this.broadcastRoomUpdate();
    this.broadcast(SERVER_MSG.COUNTDOWN, { seconds: this.countdownRemaining });

    if (this._countdownTimer) clearInterval(this._countdownTimer);
    this._countdownTimer = setInterval(() => {
      if (this._destroyed) return;
      this.countdownRemaining -= 1;
      if (this.countdownRemaining > 0) {
        this.broadcast(SERVER_MSG.COUNTDOWN, { seconds: this.countdownRemaining });
      } else {
        clearInterval(this._countdownTimer);
        this._countdownTimer = null;
        this._beginActiveMatch();
      }
    }, 1000);

    return { ok: true };
  }

  /**
   * Apply latest client input/state snapshot.
   * @param {string} id
   * @param {Object} data
   */
  handleInputState(id, data) {
    const p = this.players.get(id);
    if (!p || p.isBot || (p.flags & CAR_FLAGS.WRECKED)) return;

    const now = Date.now();
    // Lightweight rate limit: ignore packets faster than ~40Hz to prevent flood abuse
    if (p.lastInputAt && now - p.lastInputAt < 20) return;

    const spec = VEHICLE_SPECS[p.vehicleId] || VEHICLE_SPECS.bruiser;
    const oldX = p.x, oldZ = p.z;
    const half = CITY_CONFIG.worldSize / 2;
    const dt = p.lastInputAt ? Math.min(1.0, Math.max(0.016, (now - p.lastInputAt) / 1000)) : 0.1;
    const maxStepDist = spec.maxSpeed * 1.9 * dt + 6; // generous allowance for jitter/nitro/knockback

    let nextX = p.x;
    let nextZ = p.z;
    if (typeof data.x === 'number' && Number.isFinite(data.x)) {
      nextX = clamp(data.x, -half, half);
    }
    if (typeof data.z === 'number' && Number.isFinite(data.z)) {
      nextZ = clamp(data.z, -half, half);
    }
    // Reject impossible single-frame teleports
    const stepDist = Math.hypot(nextX - oldX, nextZ - oldZ);
    if (this.state !== ROOM_STATES.ACTIVE || stepDist <= maxStepDist) {
      p.x = nextX;
      p.z = nextZ;
    } else {
      const scale = maxStepDist / stepDist;
      p.x = clamp(oldX + (nextX - oldX) * scale, -half, half);
      p.z = clamp(oldZ + (nextZ - oldZ) * scale, -half, half);
    }

    if (typeof data.y === 'number' && Number.isFinite(data.y)) {
      p.y = clamp(data.y, -20, 80);
    }
    if (typeof data.rotY === 'number' && Number.isFinite(data.rotY)) {
      p.rotY = data.rotY;
    }
    if (typeof data.speed === 'number' && Number.isFinite(data.speed)) {
      p.speed = clamp(data.speed, -spec.maxSpeed * 0.6, spec.maxSpeed * 1.65);
    }
    if (typeof data.flags === 'number' && Number.isFinite(data.flags)) {
      // Preserve server-authoritative WRECKED bit
      const serverWrecked = p.flags & CAR_FLAGS.WRECKED;
      p.flags = (data.flags & ~CAR_FLAGS.WRECKED) | serverWrecked;
    }
    if (this.state === ROOM_STATES.ACTIVE && p.combo) {
      const dx = p.x - oldX, dz = p.z - oldZ;
      const side = Math.abs(dx * Math.cos(p.rotY) - dz * Math.sin(p.rotY));
      const valid = dt > 0 && dt < 0.25 && (p.flags & CAR_FLAGS.DRIFTING)
        && Math.abs(p.y) < 0.2 && side > 2 * dt && Math.hypot(dx, dz) < 90 * dt && p.speed > 10;
      p.score += p.combo.step(valid, Math.max(0, dt || 0));
    }
    p.lastInputAt = now;
  }

  /**
   * Validate a client-reported hit against another vehicle.
   * @param {string} attackerId
   * @param {Object} data
   */
  handleHitReport(attackerId, data) {
    if (this.state !== ROOM_STATES.ACTIVE) return;
    const attacker = this.players.get(attackerId);
    const victim = this.players.get(data.targetId);
    const result = this.spatialGrid.validateImpact(attacker, victim, data.speed || 0);
    if (!result.valid) return;

    this.broadcast(SERVER_MSG.DAMAGE_EVENT, {
      attackerId: attacker.id,
      attackerName: attacker.name,
      victimId: victim.id,
      victimName: victim.name,
      damage: result.damage,
      victimHp: Math.round(victim.hp),
      wrecked: result.wrecked,
    });
  }

  /**
   * Handle a player claiming to have reached an objective or checkpoint.
   * @param {string} id
   * @param {Object} data
   */
  handleReachObjective(id, data) {
    if (this.state !== ROOM_STATES.ACTIVE) return;
    const player = this.players.get(id);
    const res = this.modeController.handleReachObjective(player, data.checkpointIdx);
    if (res.won) {
      this._finishMatch('objective_reached', player.id);
    }
  }

  /**
   * Broadcast current room metadata and player roster.
   */
  broadcastRoomUpdate() {
    this.broadcast(SERVER_MSG.ROOM_UPDATE, {
      room: this.getSummary(),
      players: this.getPlayerList(),
      modeState: this.modeController.getStatePayload(),
    });
  }

  /**
   * Send a JSON message to all connected human sockets.
   * @param {string} type
   * @param {Object} payload
   */
  broadcast(type, payload) {
    const raw = JSON.stringify({ type, ...payload });
    for (const ws of this.sockets.values()) {
      if (ws.readyState === 1) {
        ws.send(raw);
      }
    }
  }

  /**
   * Get compact public room summary.
   * @returns {Object}
   */
  getSummary() {
    return {
      code: this.code,
      name: this.name,
      hostId: this.hostId,
      mode: this.mode,
      theme: this.theme,
      state: this.state,
      capacity: this.capacity,
      playerCount: this.players.size,
      humanCount: this.humanCount,
      isPublic: this.isPublic,
      fillBots: this.fillBots,
      tickHz: this._currentTickHz,
    };
  }

  /**
   * Get player roster for lobby UI.
   * @returns {Array<Object>}
   */
  getPlayerList() {
    return Array.from(this.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      vehicleId: p.vehicleId,
      isBot: p.isBot,
      ready: p.ready,
      score: Math.round(p.score),
      takedowns: p.takedowns,
    }));
  }

  /**
   * Stop all timers and release references.
   */
  destroy() {
    this._destroyed = true;
    if (this._tickTimer) {
      clearTimeout(this._tickTimer);
      this._tickTimer = null;
    }
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
    this.spatialGrid.clear();
  }

  _beginActiveMatch() {
    this.state = ROOM_STATES.ACTIVE;
    this._lastTickAt = Date.now();
    this._lastRadarAt = 0;
    for (const socket of this.sockets.values()) {
      socket.logStart?.().catch(() => console.warn('Start count unavailable'));
    }
    this.broadcast('match_start', {
      mode: this.mode, theme: this.theme, target: this.modeController.finishPoint,
      checkpoints: this.modeController.checkpoints, roundTime: this.modeController.durationSec
    });
    this.broadcastRoomUpdate();
    this._scheduleNextTick();
  }

  _scheduleNextTick() {
    if (this._destroyed || this.state !== ROOM_STATES.ACTIVE) return;
    this._currentTickHz = getAdaptiveTickRate(this.players.size);
    const intervalMs = Math.round(1000 / this._currentTickHz);
    this._tickTimer = setTimeout(() => {
      this._tick();
      this._scheduleNextTick();
    }, intervalMs);
  }

  _tick() {
    if (this._destroyed || this.state !== ROOM_STATES.ACTIVE) return;
    const now = Date.now();
    const dt = Math.min(0.15, Math.max(0.01, (now - this._lastTickAt) / 1000));
    this._lastTickAt = now;

    this._updateBots(dt);
    this.spatialGrid.rebuild(this.players.values());

    const outcome = this.modeController.update(dt, this.players.values());
    if (outcome.ended) {
      this._finishMatch(outcome.reason, outcome.winnerId);
      return;
    }

    const modeState = this.modeController.getStatePayload();

    // Per-player AOI-filtered world_snapshot (280m radius)
    for (const [id, ws] of this.sockets.entries()) {
      if (ws.readyState !== 1) continue;
      const self = this.players.get(id);
      if (!self) continue;

      const nearby = this.spatialGrid.queryRadius(self.x, self.z, NETWORK_CONFIG.aoiRadius);
      const cars = nearby.map((c) => [
        c.id,
        Math.round(c.x * 10) / 10,
        Math.round(c.y * 10) / 10,
        Math.round(c.z * 10) / 10,
        Math.round(c.rotY * 100) / 100,
        Math.round(c.speed * 10) / 10,
        Math.round(c.hp),
        c.maxHp,
        c.flags,
        Math.round(c.score),
        c.takedowns,
        c.checkpointIdx,
      ]);

      this._send(ws, SERVER_MSG.WORLD_SNAPSHOT, {
        t: now,
        cars,
        modeState,
      });
    }

    // 1Hz radar_snapshot with lightweight blips for all up to 100 players
    if (now - this._lastRadarAt >= NETWORK_CONFIG.radarIntervalMs) {
      this._lastRadarAt = now;
      const blips = Array.from(this.players.values()).map((c) => [
        c.id,
        Math.round(c.x),
        Math.round(c.z),
        (c.flags & CAR_FLAGS.WRECKED) ? 0 : 1,
      ]);
      this.broadcast(SERVER_MSG.RADAR_SNAPSHOT, { t: now, blips });
    }
  }

  _finishMatch(reason, winnerId) {
    if (this._tickTimer) {
      clearTimeout(this._tickTimer);
      this._tickTimer = null;
    }
    this.state = ROOM_STATES.FINISHED;

    const standings = Array.from(this.players.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.takedowns - a.takedowns;
      })
      .map((p) => ({
        id: p.id,
        name: p.name,
        vehicleId: p.vehicleId,
        isBot: p.isBot,
        score: Math.round(p.score),
        takedowns: p.takedowns,
        won: p.id === winnerId,
      }));

    for (const row of standings) {
      const ws = this.sockets.get(row.id);
      if (!ws?.saveScore) continue;
      ws.saveScore(row.score, row.won)
        .then(profile => this._send(ws, 'account_score', { profile }))
        .catch(() => this._send(ws, 'account_score', { failed: true }));
    }
    if (this.leaderboard) {
      for (const p of standings) {
        if (!p.isBot) {
          this.leaderboard.recordResult({
            name: p.name,
            score: p.score,
            won: p.won,
            takedowns: p.takedowns,
          });
        }
      }
    }

    this.broadcast(SERVER_MSG.MATCH_OVER, {
      reason,
      winnerId,
      standings,
    });
    this.broadcastRoomUpdate();
  }

  _resetEntitiesForMatch() {
    // Remove previous bots before re-populating
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) this.players.delete(id);
    }

    let idx = 0;
    for (const p of this.players.values()) {
      const spec = VEHICLE_SPECS[p.vehicleId] || VEHICLE_SPECS.bruiser;
      const spawn = this._pickSpawnPosition(idx++);
      p.x = spawn.x;
      p.y = 0;
      p.z = spawn.z;
      p.rotY = spawn.rotY;
      p.speed = 0;
      p.hp = spec.maxHp;
      p.maxHp = spec.maxHp;
      p.flags = CAR_FLAGS.NONE;
      p.combo = new DriftCombo();
      p.score = 0;
      p.takedowns = 0;
      p.checkpointIdx = 0;
      p.lastHitBy = null;
    }
  }

  _populateBots() {
    const target = Math.min(this.capacity, Math.max(this.players.size, 8));
    const vehicles = Object.values(VEHICLE_IDS);
    while (this.players.size < target) {
      this._botCounter += 1;
      const id = `bot_${this.code}_${this._botCounter}`;
      const vehicleId = vehicles[this._botCounter % vehicles.length];
      const spec = VEHICLE_SPECS[vehicleId];
      const spawn = this._pickSpawnPosition(this.players.size);
      this.players.set(id, {
        id,
        name: `BOT-${this._botCounter}`,
        vehicleId,
        isBot: true,
        ready: true,
        x: spawn.x,
        y: 0,
        z: spawn.z,
        rotY: spawn.rotY,
        speed: 0,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        flags: CAR_FLAGS.NONE,
        score: 0,
        takedowns: 0,
        checkpointIdx: 0,
        lastHitBy: null,
        _botSteerTimer: Math.random() * 2,
        _botTargetAngle: spawn.rotY,
      });
    }
  }

  _updateBots(dt) {
    const half = CITY_CONFIG.worldSize / 2 - 40;
    for (const p of this.players.values()) {
      if (!p.isBot || (p.flags & CAR_FLAGS.WRECKED)) continue;

      p._botSteerTimer -= dt;
      if (p._botSteerTimer <= 0) {
        p._botSteerTimer = 1.2 + Math.random() * 2.2;
        const distFromCenter = Math.hypot(p.x, p.z);
        if (distFromCenter > this.modeController.zoneRadius * 0.75) {
          p._botTargetAngle = Math.atan2(-p.x, -p.z);
        } else {
          p._botTargetAngle += (Math.random() - 0.5) * 1.6;
        }
      }

      const spec = VEHICLE_SPECS[p.vehicleId] || VEHICLE_SPECS.bruiser;
      const diff = Math.atan2(
        Math.sin(p._botTargetAngle - p.rotY),
        Math.cos(p._botTargetAngle - p.rotY)
      );
      p.rotY += clamp(diff, -spec.turnRate * dt, spec.turnRate * dt);
      p.speed = Math.min(spec.maxSpeed * 0.68, p.speed + spec.accel * 0.6 * dt);
      p.x = clamp(p.x + Math.sin(p.rotY) * p.speed * dt, -half, half);
      p.z = clamp(p.z + Math.cos(p.rotY) * p.speed * dt, -half, half);
    }
  }

  /**
   * @param {number} index
   * @returns {{ x: number, z: number, rotY: number }}
   */
  _pickSpawnPosition(index) {
    const ringRadius = 48 + Math.floor(index / 12) * 26;
    const angle = ((index % 12) / 12) * Math.PI * 2;
    const x = Math.cos(angle) * ringRadius;
    const z = Math.sin(angle) * ringRadius;
    const rotY = Math.atan2(-x, -z);
    return { x, z, rotY };
  }

  /**
   * @param {import('ws').WebSocket} ws
   * @param {string} type
   * @param {Object} payload
   */
  _send(ws, type, payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ type, ...payload }));
    }
  }
}
