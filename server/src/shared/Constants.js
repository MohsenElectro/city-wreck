/**
 * Shared constants and protocol definitions for City Wreck server.
 */

export const CITY_CONFIG = Object.freeze({
  gridCount: 10,
  blockSize: 110,
  roadWidth: 34,
  worldSize: 1440,
});

export const THEMES = Object.freeze({
  NEON_NIGHT: 'neon_night',
  IRON_DUST: 'iron_dust',
});

export const GAME_MODES = Object.freeze({
  POINT_TO_POINT: 'point_to_point',
  LAST_CAR_STANDING: 'last_car_standing',
  CHECKPOINT_CHAOS: 'checkpoint_chaos',
  DESTRUCTION_RUSH: 'destruction_rush',
});

export const VEHICLE_IDS = Object.freeze({
  SPEEDSTER: 'speedster',
  BRUISER: 'bruiser',
  JUGGERNAUT: 'juggernaut',
});

export const VEHICLE_SPECS = Object.freeze({
  [VEHICLE_IDS.SPEEDSTER]: {
    maxHp: 100,
    maxSpeed: 72,
    accel: 34,
    turnRate: 2.35,
    damageMult: 0.85,
    armor: 0.9,
    mass: 1.0,
    nitroBoost: 1.45,
  },
  [VEHICLE_IDS.BRUISER]: {
    maxHp: 145,
    maxSpeed: 60,
    accel: 28,
    turnRate: 2.0,
    damageMult: 1.15,
    armor: 1.1,
    mass: 1.45,
    nitroBoost: 1.35,
  },
  [VEHICLE_IDS.JUGGERNAUT]: {
    maxHp: 210,
    maxSpeed: 50,
    accel: 22,
    turnRate: 1.65,
    damageMult: 1.45,
    armor: 1.35,
    mass: 2.1,
    nitroBoost: 1.25,
  },
});

/**
 * Bitmask flags packed into world_snapshot car tuples.
 */
export const CAR_FLAGS = Object.freeze({
  NONE: 0,
  NITRO: 1,
  ABILITY: 2,
  DRIFTING: 4,
  WRECKED: 8,
});

export const ROOM_STATES = Object.freeze({
  LOBBY: 'lobby',
  COUNTDOWN: 'countdown',
  ACTIVE: 'active',
  FINISHED: 'finished',
});

export const NETWORK_CONFIG = Object.freeze({
  aoiRadius: 280,
  radarIntervalMs: 1000,
  countdownSeconds: 10,
  minCapacity: 2,
  maxCapacity: 100,
  defaultCapacity: 16,
  roomCodeLength: 6,
});

/**
 * Client -> Server message types.
 */
export const CLIENT_MSG = Object.freeze({
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  PLAYER_READY: 'player_ready',
  START_MATCH: 'start_match',
  INPUT_STATE: 'input_state',
  HIT_REPORT: 'hit_report',
  REACH_OBJECTIVE: 'reach_objective',
  PING_CHECK: 'ping_check',
});

/**
 * Server -> Client message types.
 */
export const SERVER_MSG = Object.freeze({
  ROOM_JOINED: 'room_joined',
  ROOM_UPDATE: 'room_update',
  COUNTDOWN: 'countdown',
  WORLD_SNAPSHOT: 'world_snapshot',
  RADAR_SNAPSHOT: 'radar_snapshot',
  DAMAGE_EVENT: 'damage_event',
  MATCH_OVER: 'match_over',
  PONG_CHECK: 'pong_check',
  ERROR_MSG: 'error_msg',
});

/**
 * Compute adaptive tick rate (Hz) based on connected/active entity count.
 * @param {number} count
 * @returns {number}
 */
export function getAdaptiveTickRate(count) {
  if (count <= 16) return 20;
  if (count <= 50) return 15;
  return 10;
}

/**
 * Clamp a number into [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
