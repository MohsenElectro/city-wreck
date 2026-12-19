import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { CLIENT_MSG, SERVER_MSG } from './shared/Constants.js';
import { LeaderboardStore } from './storage/LeaderboardStore.js';
import { RoomManager } from './rooms/RoomManager.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const startedAt = Date.now();

const leaderboard = new LeaderboardStore();
const roomManager = new RoomManager(leaderboard);

/**
 * Apply permissive CORS headers for GitHub Pages / cross-origin clients.
 * @param {http.ServerResponse} res
 */
function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * Send a JSON HTTP response.
 * @param {http.ServerResponse} res
 * @param {number} statusCode
 * @param {Object} data
 */
function sendJson(res, statusCode, data) {
  setCorsHeaders(res);
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    const stats = roomManager.getStats();
    sendJson(res, 200, {
      ok: true,
      rooms: stats.rooms,
      players: stats.players,
      uptime: Math.floor((Date.now() - startedAt) / 1000),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
    const limit = Number(url.searchParams.get('limit')) || 50;
    sendJson(res, 200, {
      ok: true,
      entries: leaderboard.getTop(limit),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/rooms') {
    sendJson(res, 200, {
      ok: true,
      rooms: roomManager.getPublicRooms(),
    });
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

const wss = new WebSocketServer({
  server,
  perMessageDeflate: false,
  maxPayload: 64 * 1024,
});

/**
 * Send a JSON WebSocket error payload.
 * @param {import('ws').WebSocket} ws
 * @param {string} message
 */
function sendError(ws, message) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: SERVER_MSG.ERROR_MSG, message }));
  }
}

wss.on('connection', (ws) => {
  const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      sendError(ws, 'Invalid JSON payload.');
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case CLIENT_MSG.CREATE_ROOM: {
        roomManager.createRoom(playerId, ws, msg);
        break;
      }
      case CLIENT_MSG.JOIN_ROOM: {
        const res = roomManager.joinRoom(playerId, ws, msg.code, msg);
        if (!res.ok) sendError(ws, res.error);
        break;
      }
      case CLIENT_MSG.PLAYER_READY: {
        const room = roomManager.getRoomForPlayer(playerId);
        if (room) room.setPlayerReady(playerId, msg.ready);
        break;
      }
      case CLIENT_MSG.START_MATCH: {
        const room = roomManager.getRoomForPlayer(playerId);
        if (!room) {
          sendError(ws, 'You are not in a room.');
          break;
        }
        const res = room.startMatch(playerId);
        if (!res.ok) sendError(ws, res.error);
        break;
      }
      case CLIENT_MSG.INPUT_STATE: {
        const room = roomManager.getRoomForPlayer(playerId);
        if (room) room.handleInputState(playerId, msg);
        break;
      }
      case CLIENT_MSG.HIT_REPORT: {
        const room = roomManager.getRoomForPlayer(playerId);
        if (room) room.handleHitReport(playerId, msg);
        break;
      }
      case CLIENT_MSG.REACH_OBJECTIVE: {
        const room = roomManager.getRoomForPlayer(playerId);
        if (room) room.handleReachObjective(playerId, msg);
        break;
      }
      case CLIENT_MSG.PING_CHECK: {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: SERVER_MSG.PONG_CHECK,
            t: msg.t || Date.now(),
            serverTime: Date.now(),
          }));
        }
        break;
      }
      default:
        sendError(ws, `Unknown message type: ${msg.type}`);
    }
  });

  ws.on('close', () => {
    roomManager.leaveCurrentRoom(playerId);
  });

  ws.on('error', () => {
    roomManager.leaveCurrentRoom(playerId);
  });
});

async function bootstrap() {
  await leaderboard.load();
  server.listen(PORT, HOST, () => {
    console.log(`[city-wreck-server] Listening on http://${HOST}:${PORT}`);
  });
}

async function shutdown() {
  await leaderboard.flush();
  wss.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

bootstrap().catch((err) => {
  console.error('[city-wreck-server] Fatal startup error:', err);
  process.exit(1);
});
