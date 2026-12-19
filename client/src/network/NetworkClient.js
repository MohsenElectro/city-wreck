import { resolveServerUrl, toHealthUrl } from '../config.js';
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
      yaw: lerpAngle(a.yaw ?? 0, b.yaw ?? 0, alpha),
      speed: (a.speed ?? 0) + ((b.speed ?? 0) - (a.speed ?? 0)) * alpha
    };
  }
}

/**
 * WebSocket multiplayer client with auto-reconnect, Render cold-start
 * /health wake-up ping, room creation (2..100 players), and invite links.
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
    this.interpolator = new EntityInterpolator(100);
    this.roomCode = null;
    this.isHost = false;
  }

  /**
   * Registers an event listener.
   * @param {string} event
   * @param {Function} fn
   */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
  }

  /**
   * Emits an internal event to listeners.
   * @param {string} event
   * @param {*} payload
   */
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

  /**
   * Connects to the WebSocket server.
   * @returns {Promise<boolean>}
   */
  async connect() {
    if (this.connected && this.ws && this.ws.readyState === WebSocket.OPEN) return true;
    if (this.connecting) return false;
    this.manualClose = false;
    this.connecting = true;
    this.url = resolveServerUrl();

    await this.wakeUpServer(4000);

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
          if (msg.type === 'snapshot' && Array.isArray(msg.players)) {
            const active = new Set();
            const now = performance.now();
            for (const p of msg.players) {
              active.add(p.id);
              this.interpolator.push(p.id, p, now);
            }
            this.interpolator.prune(active);
          }
          this.emit(msg.type || 'message', msg);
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
    if (this.reconnectTimer || this.reconnectAttempts >= 5) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(8000, 1000 * this.reconnectAttempts);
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
    this.connected = false;
    this.connecting = false;
  }

  /**
   * Sends a JSON message if connected.
   * @param {string} type
   * @param {object} [data={}]
   * @returns {boolean}
   */
  send(type, data = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type, ...data }));
    return true;
  }

  /**
   * Requests creation of a new room.
   * @param {object} options
   * @param {object} playerInfo
   */
  createRoom(options, playerInfo) {
    const maxPlayers = Math.max(CITY_CONFIG.minPlayers, Math.min(CITY_CONFIG.maxPlayers, Number(options.maxPlayers) || 12));
    this.send('create_room', {
      options: {
        maxPlayers,
        mode: options.mode || 'point_to_point',
        theme: options.theme || 'neon_night',
        fillBots: options.fillBots !== false
      },
      player: playerInfo
    });
  }

  /**
   * Joins an existing room by code.
   * @param {string} code
   * @param {object} playerInfo
   */
  joinRoom(code, playerInfo) {
    this.send('join_room', {
      code: String(code || '').trim().toUpperCase(),
      player: playerInfo
    });
  }

  /**
   * Starts the current room match (host only).
   */
  startMatch() {
    this.send('start_match', { code: this.roomCode });
  }

  /**
   * Sends local vehicle telemetry to the server.
   * @param {object} state
   */
  sendState(state) {
    this.send('state', state);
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
