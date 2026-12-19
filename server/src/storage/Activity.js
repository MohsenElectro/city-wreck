import { createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { driverName } from '../shared/DriverName.js';

export class Activity {
  constructor(db, digest = process.env.CW_ADMIN_DIGEST) {
    this.db = db;
    this.digest = /^[a-f0-9]{64}$/.test(digest) ? Buffer.from(digest, 'hex') : null;
    this.sessions = new Map();
    this.limits = new Map();
  }

  async init() {
    await this.db.query(`CREATE TABLE IF NOT EXISTS cw_activity (
      name TEXT NOT NULL, guest BOOLEAN NOT NULL, solo BOOLEAN NOT NULL,
      starts INTEGER NOT NULL DEFAULT 1, last_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(name, guest, solo))`);
  }

  async start(name, guest, solo = false) {
    if (!this.db || !driverName(name)) return;
    await this.db.query(`INSERT INTO cw_activity(name,guest,solo) VALUES ($1,$2,$3)
      ON CONFLICT (name,guest,solo) DO UPDATE SET starts=cw_activity.starts+1,last_start=NOW()`,
      [name, guest, solo]);
  }

  async handle(req, res, path, accounts, rooms, send) {
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, data = {}) => send(res, status, data);
    if (!this.db) return reply(503);
    const now = Date.now();
    for (const [k, v] of this.sessions) if (v < now) this.sessions.delete(k);
    const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    try {
      if (path === '/api/admin/list' || path === '/api/admin/logout') {
        if (!this.sessions.has(token)) return reply(401);
        if (path.endsWith('logout')) {
          this.sessions.delete(token);
          return reply(200);
        }
        const { rows } = await this.db.query(`SELECT a.name,a.guest,a.solo,a.starts,a.last_start,
          d.score,d.matches,d.wins, SUM(a.starts) FILTER (WHERE NOT solo) OVER () AS online,
          SUM(a.starts) FILTER (WHERE solo) OVER () AS offline
          FROM cw_activity a LEFT JOIN cw_drivers d ON NOT a.guest AND d.name=a.name
          ORDER BY last_start DESC LIMIT 500`);
        const active = [];
        for (const room of rooms.rooms.values()) {
          if (room.state !== 'active') continue;
          for (const p of room.players.values()) if (!p.isBot) active.push(p.name);
        }
        return reply(200, { rows, active });
      }
      const solo = path === '/api/solo';
      if (!solo && path !== '/api/admin/login') return reply(404);
      if (!req.headers['content-type']?.startsWith('application/json')) return reply(415);
      const ip = process.env.RENDER ? req.headers['x-forwarded-for']?.split(',').at(-1) : req.socket.remoteAddress;
      const key = solo + ':' + ip;
      for (const [k, v] of this.limits) if (v.until < now) this.limits.delete(k);
      const count = this.limits.get(key) || { n: 0, until: now + 60000 };
      this.limits.set(key, count);
      if (++count.n > (solo ? 20 : 6)) return reply(429);
      let body = '';
      req.setEncoding('utf8');
      for await (const part of req) {
        body += part;
        if (body.length > 512) return reply(413);
      }
      const data = JSON.parse(body);
      if (solo) {
        const account = accounts.session(token);
        const name = driverName(data?.name);
        if (!name || (token && account !== name)) return reply(400);
        await this.start(name, !account, true);
        return reply(200);
      }
      const digest = createHash('sha256').update(String(data?.password || '')).digest();
      if (!this.digest || !timingSafeEqual(digest, this.digest) || data?.name !== 'CityWreckAdmin') return reply(401);
      const session = randomBytes(32).toString('hex');
      this.sessions.set(session, now + 15 * 60000);
      return reply(200, { token: session });
    } catch (e) {
      return reply(e instanceof SyntaxError ? 400 : 503);
    }
  }
}
