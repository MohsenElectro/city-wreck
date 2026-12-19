import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { driverName } from '../shared/DriverName.js';

const derive = promisify(scrypt);
const hash = (password, salt) => derive(password, salt, 64, {
  N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024
});

export class Accounts {
  constructor(db) {
    this.db = db;
    this.sessions = new Map();
    this.requests = new Map();
    this.busy = 0;
  }

  async init() {
    await this.db.query(`CREATE TABLE IF NOT EXISTS cw_drivers (
      name TEXT PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0,
      matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0
    )`);
  }

  session(token) {
    const s = this.sessions.get(token);
    return s?.until > Date.now() ? s.name : null;
  }

  async record(name, score, won) {
    const result = await this.db.query(
      `UPDATE cw_drivers SET score=score+$2, best=GREATEST(best,$2),
       matches=matches+1, wins=wins+$3 WHERE name=$1 RETURNING name,score,best,matches,wins`,
      [name, Math.max(0, Math.round(score)), Number(won)]);
    return result.rows[0];
  }

  async handle(req, res, action, send) {
    res.setHeader('Cache-Control', 'no-store');
    const reply = (status, data = {}) => send(res, status, data);
    const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    if (action === 'logout') {
      this.sessions.delete(token);
      return reply(200);
    }
    if (!this.db) return reply(503);
    if (!['login', 'register'].includes(action)) return reply(404);
    const now = Date.now();
    for (const [id, s] of this.sessions) if (s.until <= now) this.sessions.delete(id);
    for (const [id, s] of this.requests) if (s.until <= now) this.requests.delete(id);
    const ip = process.env.RENDER ? req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress : req.socket.remoteAddress;
    const limit = this.requests.get(ip) || { count: 0, until: now + 60000 };
    this.requests.set(ip, limit);
    if (++limit.count > 12 || this.busy >= 3 || this.sessions.size >= 10000) return reply(429);
    if (!req.headers['content-type']?.startsWith('application/json')) return reply(415);
    this.busy++;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024) return reply(413);
      }
      const data = JSON.parse(body);
      const name = driverName(data?.name);
      const password = data?.password;
      if (!name || typeof password !== 'string' || password.length < 12 || password.length > 128) return reply(400);
      if (action === 'register') {
        const salt = randomBytes(16).toString('hex');
        const digest = (await hash(password, salt)).toString('hex');
        const insert = await this.db.query(
          'INSERT INTO cw_drivers(name,salt,digest) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING name',
          [name, salt, digest]);
        if (!insert.rows.length) return reply(409);
      }
      const row = (await this.db.query('SELECT * FROM cw_drivers WHERE name=$1', [name])).rows[0];
      if (action === 'login') {
        const digest = await hash(password, row?.salt || 'missing');
        if (!row || !timingSafeEqual(digest, Buffer.from(row.digest, 'hex'))) return reply(401);
      }
      const key = randomBytes(32).toString('hex');
      this.sessions.set(key, { name, until: now + 86400000 });
      const { score, best, matches, wins } = row;
      return reply(200, { token: key, name, score, best, matches, wins });
    } catch (error) {
      return reply(error instanceof SyntaxError ? 400 : 503);
    } finally {
      this.busy--;
    }
  }
}
