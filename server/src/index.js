import { Activity } from './storage/Activity.js';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { Accounts } from './storage/Accounts.js';
import { driverName } from './shared/DriverName.js';
import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { CLIENT_MSG, SERVER_MSG } from './shared/Constants.js';
import { LeaderboardStore } from './storage/LeaderboardStore.js';
import { RoomManager } from './rooms/RoomManager.js';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const startedAt = Date.now();

const db = process.env.DATABASE_URL ? new pg.Pool({
  connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 7000
}) : null;
db?.on('error', () => console.error('Database connection lost'));
const accounts = new Accounts(db);
const activity = new Activity(db);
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

  const url = new URL('http://localhost' + (req.url || '/'));
  if (req.method === 'POST' && (url.pathname.startsWith('/api/admin/') || url.pathname === '/api/solo')) {
    return activity.handle(req, res, url.pathname, accounts, roomManager, sendJson);
  }
  if (req.method === 'GET' && (url.pathname === '/' || /^\/(src|vendor|styles)\/[a-zA-Z0-9_./-]+\.(js|css)$/.test(url.pathname))) {
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    const mime = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
    readFile(new URL('../../client' + file, import.meta.url)).then(content => {
      res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8', 'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
      res.end(content);
    }).catch(() => sendJson(res, 404, {}));
    return;
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/account/')) {
    return accounts.handle(req, res, url.pathname.slice(13), sendJson);
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    const stats = roomManager.getStats();
    sendJson(res, 200, {
      ok: true, accounts: !!db,
      rooms: stats.rooms,
      players: stats.players,
      uptime: Math.floor((Date.now() - startedAt) / 1000),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
    const limit = Math.min(100, Math.max(1, Math.trunc(Number(url.searchParams.get('limit')) || 50)));
    if (db) {
      db.query('SELECT name,score,wins,matches,best FROM cw_drivers WHERE matches>0 ORDER BY score DESC, name LIMIT $1', [limit])
        .then(({ rows }) => sendJson(res, 200, { ok: true, entries: rows }))
        .catch(() => sendJson(res, 503, { ok: false }));
      return;
    }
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

    if ([CLIENT_MSG.CREATE_ROOM, CLIENT_MSG.JOIN_ROOM].includes(msg.type)) {
      const name = driverName(msg.playerName);
      const account = accounts.session(msg.token);
      if (!name || (msg.token && account !== name)) {
        return sendError(ws, 'Invalid name or expired session. Sign in again.');
      }
      msg.logStart = () => activity.start(name, !account);
      msg.saveScore = account ? (score, won) => accounts.record(account, score, won) : null;
      msg.playerName = account || 'G-' + name;
      delete msg.roomName;
      delete msg.name;
    }
    switch (msg.type) {
      case CLIENT_MSG.CREATE_ROOM: {
        roomManager.createRoom(playerId, ws, msg);
        ws.logStart = msg.logStart;
        ws.saveScore = msg.saveScore;
        break;
      }
      case CLIENT_MSG.JOIN_ROOM: {
        const res = roomManager.joinRoom(playerId, ws, msg.code, msg);
        if (!res.ok) sendError(ws, res.error);
        else { ws.logStart = msg.logStart; ws.saveScore = msg.saveScore; }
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
  if (db) { await accounts.init(); await activity.init(); }
  await leaderboard.load();
  server.listen(PORT, HOST, () => {
    console.log(`[city-wreck-server] Listening on http://${HOST}:${PORT}`);
  });
}

async function shutdown() {
  await leaderboard.flush();
  await db?.end();
  wss.close();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

bootstrap().catch((err) => {
  console.error('[city-wreck-server] Fatal startup error:', err);
  process.exit(1);
});
