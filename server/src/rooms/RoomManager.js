import { NETWORK_CONFIG } from '../shared/Constants.js';
import { GameRoom } from './GameRoom.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Manages lifecycle, 6-char room codes, invite lookup, and public listings.
 */
export class RoomManager {
  /**
   * @param {import('../storage/LeaderboardStore.js').LeaderboardStore} leaderboard
   */
  constructor(leaderboard) {
    this.leaderboard = leaderboard;
    /** @type {Map<string, GameRoom>} */
    this.rooms = new Map();
    /** @type {Map<string, string>} playerId -> roomCode */
    this.playerToRoom = new Map();
  }

  /**
   * Generate a unique 6-character invite code.
   * @returns {string}
   */
  generateCode() {
    for (let attempt = 0; attempt < 200; attempt++) {
      let code = '';
      for (let i = 0; i < NETWORK_CONFIG.roomCodeLength; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `CW${Date.now().toString(36).slice(-4).toUpperCase()}`;
  }

  /**
   * Create a new room and join the host.
   * @param {string} hostId
   * @param {import('ws').WebSocket} ws
   * @param {Object} options
   * @returns {GameRoom}
   */
  createRoom(hostId, ws, options = {}) {
    this.leaveCurrentRoom(hostId);
    const code = this.generateCode();
    const room = new GameRoom({
      code,
      hostId,
      name: options.roomName || options.name,
      mode: options.mode,
      theme: options.theme,
      capacity: options.capacity,
      isPublic: options.isPublic,
      fillBots: options.fillBots,
      leaderboard: this.leaderboard,
      onEmpty: (emptyCode) => this.rooms.delete(emptyCode),
    });

    this.rooms.set(code, room);
    this.playerToRoom.set(hostId, code);
    room.addPlayer(hostId, ws, {
      name: options.playerName || options.name,
      vehicleId: options.vehicleId,
    });
    return room;
  }

  /**
   * Join an existing room by 6-char code.
   * @param {string} playerId
   * @param {import('ws').WebSocket} ws
   * @param {string} code
   * @param {Object} [profile]
   * @returns {{ ok: boolean, room?: GameRoom, error?: string }}
   */
  joinRoom(playerId, ws, code, profile = {}) {
    const normalized = String(code || '').trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      return { ok: false, error: 'Room not found.' };
    }
    if (room.humanCount >= room.capacity) {
      return { ok: false, error: 'Room is full.' };
    }

    this.leaveCurrentRoom(playerId);
    this.playerToRoom.set(playerId, normalized);
    room.addPlayer(playerId, ws, {
      name: profile.playerName || profile.name,
      vehicleId: profile.vehicleId,
    });
    return { ok: true, room };
  }

  /**
   * Remove a player from their current room, if any.
   * @param {string} playerId
   */
  leaveCurrentRoom(playerId) {
    const code = this.playerToRoom.get(playerId);
    if (!code) return;
    this.playerToRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (room) {
      room.removePlayer(playerId);
    }
  }

  /**
   * Look up the room a player currently belongs to.
   * @param {string} playerId
   * @returns {GameRoom|null}
   */
  getRoomForPlayer(playerId) {
    const code = this.playerToRoom.get(playerId);
    return code ? this.rooms.get(code) || null : null;
  }

  /**
   * Return public room summaries for lobby browser.
   * @returns {Array<Object>}
   */
  getPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (room.isPublic) {
        list.push(room.getSummary());
      }
    }
    return list;
  }

  /**
   * Aggregate server health counts.
   * @returns {{ rooms: number, players: number }}
   */
  getStats() {
    let players = 0;
    for (const room of this.rooms.values()) {
      players += room.humanCount;
    }
    return { rooms: this.rooms.size, players };
  }
}
