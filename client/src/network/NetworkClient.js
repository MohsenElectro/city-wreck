import { DEFAULT_SERVER_URL, resolveServerUrl, toHealthUrl } from '../config.js';
import { CITY_CONFIG } from '../shared/Constants.js';

/**
 * Normalizes an angle difference to [-PI, PI] and linearly interpolates.
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
function lerpAngle(a, b, t) {
  let diff = (b - a) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Buffers remote entity snapshots and interpolates them ~100ms in the past
 * for smooth 60fps rendering from 20Hz server ticks.
 */
export class EntityInterpolator {
  /**
   * @param {number} [delayMs=100]
   */
  constructor(delayMs = 100) {
    this.delayMs = delayMs;
    /** @type {Map<string, Array<{t:number, state:object}>>} */
    this.buffers = new Map();
  }

  clear() {
    this.buffers.clear();
  }

  /**
   * Pushes a new authoritative snapshot for an entity.
   * @param {string} id
   * @param {object} state
   * @param {number} [now=performance.now()]
   */
  push(id, state, now = performance.now()) {
    let list = this.buffers.get(id);
    if (!list) {
      list = [];
      this.buffers.set(id, list);
    }
    list.push({ t: now, state });
    if (list.length > 10) list.shift();
  }

  /**
   * Removes stale entities no longer in the latest snapshot.
   * @param {Set<string>} activeIds
   */
  prune(activeIds) {
    for (const id of this.buffers.keys()) {
      if (!activeIds.has(id)) this.buffers.delete(id);
    }
  }

  /**
   * Samples an interpolated state for `id`.
   * @param {string} id
   * @param {number} [now=performance.now()]
   * @returns {object|null}
   */
  sample(id, now = performance.now()) {
    const list = this.buffers.get(id);
    if (!list || list.length === 0) return null;
    if (list.length === 1) return list[0].state;

    const renderTime = now - this.delayMs;
    let older = list[0];
    let newer = list[list.length - 1];

    for (let i = 0; i < list.length - 1; i++) {
      if (list[i].t <= renderTime && list[i + 1].t >= renderTime) {
        older = list[i];
        newer = list[i + 1];
        break;
      }
    }

    const span = Math.max(1, newer.t - older.t);
    const alpha = Math.max(0, Math.min(1, (renderTime - older.t) / span));
    const a = older.state;
    const b = newer.state;

    return {
      ...b,
      x: (a.x ?? 0) + ((b.x ?? 0) - (a.x ?? 0)) * alpha,
      y: (a.y ?? 0) + ((b.y ?? 0) - (a.y ?? 0)) * alpha,
      z: (a.z ?? 0) + ((b.z ?? 0) - (a.z ?? 0)) * alpha,
      rotY: lerpAngle(a.rotY ?? a.yaw ?? 0, b.rotY ?? b.yaw ?? 0, alpha),
      yaw: lerpAngle(a.rotY ?? a.yaw ?? 0, b.rotY ?? b.yaw ?? 0, alpha),
      speed: (a.speed ?? 0) + ((b.speed ?? 0) - (a.speed ?? 0)) * alpha
    };
  }
}

/**
 * WebSocket multiplayer client matching the authoritative Render server protocol.
 */
export class NetworkClient {
  constructor() {
    this.url = resolveServerUrl();
    /** @type {WebSocket|null} */
    this.ws = null;
    this.connected = false;
    this.connecting = false;
    this.manualClose = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.listeners = new Map();
    this.interpolator = new EntityInterpolator(140);
    this.roomCode = null;
    this.playerId = null;
    this.isHost = false;
    this.radarBlips = [];
  }

  /** @param {string} event @param {Function} fn */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
  }

  /** @param {string} event @param {*} payload */
  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) fn(payload);
  }

  /**
   * Pings the server /health endpoint to wake up sleeping Render dynos.
   * @param {number} [timeoutMs=8000]
   * @returns {Promise<boolean>}
   */
  async wakeUpServer(timeoutMs = 8000) {
    this.url = resolveServerUrl();
    const healthUrl = toHealthUrl(this.url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(healthUrl, { signal: ctrl.signal, cache: 'no-store' });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** @returns {Promise<boolean>} */
  async connect() {
    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) return true;
    if (this.connecting) return false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.manualClose = false;
    this.connecting = true;
    this.url = resolveServerUrl();

    this.emit('wakeup', { phase: 'pinging', url: this.url });
    const awake = await this.wakeUpServer(4000);
    this.emit('wakeup', { phase: awake ? 'ready' : 'connecting', ok: awake });

    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(this.url);
        this.ws = ws;

        ws.addEventListener('open', () => {
          this.connected = true;
          this.connecting = false;
          this.reconnectAttempts = 0;
          this.emit('open', { url: this.url });
          resolve(true);
        });

        ws.addEventListener('message', (ev) => {
          let msg;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }
          if (msg.type === 'room_joined') {
            this.roomCode = msg.room?.code || msg.code || this.roomCode;
            this.playerId = msg.playerId || this.playerId;
            this.isHost = msg.room ? msg.room.hostId === this.playerId : !!msg.isHost;
          } else if (msg.type === 'world_snapshot' && Array.isArray(msg.cars || msg.entities || msg.players)) {
            const rows = msg.cars || msg.entities || msg.players;
            const active = new Set();
            const now = performance.now();
            for (const row of rows) {
              if (Array.isArray(row)) {
                // [id, x, y, z, rotY, speed, hp, maxHp, flags, score, takedowns, checkpointIdx]
                const [id, x, y, z, rotY, speed, hp, maxHp, flags, score, takedowns, checkpointIdx] = row;
                active.add(id);
                this.interpolator.push(id, {
                  id, x, y, z, rotY, yaw: rotY, speed, hp, maxHp,
                  flags, score, kills: takedowns || 0, takedowns: takedowns || 0,
                  checkpointIdx: checkpointIdx || 0, alive: hp > 0
                }, now);
              } else if (row && row.id) {
                active.add(row.id);
                this.interpolator.push(row.id, row, now);
              }
            }
            this.interpolator.prune(active);
          } else if (msg.type === 'radar_snapshot' && Array.isArray(msg.blips)) {
            this.radarBlips = msg.blips;
          }
          this.emit(msg.type === 'error_msg' ? 'error' : msg.type || 'message', msg);
        });

        ws.addEventListener('close', () => {
          this.connected = false;
          this.connecting = false;
          this.emit('close', {});
          if (!this.manualClose) this._scheduleReconnect();
          resolve(false);
        });

        ws.addEventListener('error', () => {
          this.connecting = false;
          this.emit('error', { message: 'خطا در اتصال به سرور' });
          resolve(false);
        });
      } catch {
        this.connecting = false;
        resolve(false);
      }
    });
  }

  _scheduleReconnect() {
    if (this.reconnectTimer || this.reconnectAttempts >= 6) return;
    this.reconnectAttempts += 1;
    const baseDelay = Math.min(12000, 1000 * Math.pow(1.6, this.reconnectAttempts - 1));
    const jitter = Math.random() * 400;
    const delay = Math.round(baseDelay + jitter);
    this.emit('reconnecting', { attempt: this.reconnectAttempts, maxAttempts: 6, delayMs: delay });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) this.connect();
    }, delay);
  }

  disconnect() {
    this.manualClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
    this.playerId = this.roomCode = null;
    this.connected = false;
    this.connecting = false;
  }

  /** @param {string} type @param {object} [data={}] */
  send(type, data = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type, ...data }));
    return true;
  }

  /**
   * Requests creation of a new room.
   * @param {object} settings
   * @param {object} profile
   */
  createRoom(settings, profile) {
    const capacity = Math.max(CITY_CONFIG.minPlayers, Math.min(CITY_CONFIG.maxPlayers, Number(settings.maxPlayers || settings.capacity) || 12));
    this.send('create_room', {
      mode: settings.mode || 'point_to_point',
      theme: settings.theme || 'neon_night',
      capacity,
      fillBots: settings.fillBots !== false,
      playerName: profile.name,
      token: this.url === DEFAULT_SERVER_URL || this.url === 'ws://localhost:3000' ? profile.token : undefined,
      vehicleId: profile.carId
    });
  }

  /**
   * Joins an existing room by code.
   * @param {string} code
   * @param {object} profile
   */
  joinRoom(code, profile) {
    this.send('join_room', {
      code: String(code || '').trim().toUpperCase(),
      playerName: profile.name,
      token: this.url === DEFAULT_SERVER_URL || this.url === 'ws://localhost:3000' ? profile.token : undefined,
      vehicleId: profile.carId
    });
  }

  startMatch() {
    this.send('start_match');
  }

  /**
   * Sends local vehicle telemetry to the server.
   * @param {object} car
   */
  sendInputState(car) {
    const flags = (car.nitroActive ? 1 : 0) | (car.drifting ? 4 : 0) | (car.abilityActive ? 2 : 0);
    this.send('input_state', {
      x: car.x,
      y: car.y,
      z: car.z,
      rotY: car.rotY ?? car.yaw ?? 0,
      speed: car.speed || 0,
      flags
    });
  }

  /**
   * Reports a collision hit to the server.
   * @param {string} targetId
   * @param {number} speed
   */
  sendHitReport(targetId, speed) {
    this.send('hit_report', { targetId, speed });
  }

  /**
   * Reports reaching the current checkpoint/destination.
   * @param {number} [checkpointIdx=0]
   */
  sendReachObjective(checkpointIdx = 0) {
    this.send('reach_objective', { checkpointIdx });
  }

  /**
   * Generates a shareable invite link for a room code.
   * @param {string} [code=this.roomCode]
   * @returns {string}
   */
  generateInviteLink(code = this.roomCode) {
    const clean = String(code || '').trim().toUpperCase();
    return `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(clean)}`;
  }
}
