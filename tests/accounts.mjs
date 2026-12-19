import test from 'node:test';
import assert from 'node:assert/strict';
import { driverName, aliases } from '../server/src/shared/DriverName.js';
import { aliases as clientAliases } from '../client/src/shared/DriverName.js';
import { Accounts } from '../server/src/storage/Accounts.js';
import { Readable } from 'node:stream';

test('driver names use the same approved aliases on both ends', () => {
  assert.deepEqual(aliases, clientAliases);
  assert.equal(driverName('تندر ۱۲۳'), 'تندر 123');
  assert.equal(driverName('falcon123'), 'Falcon 123');
  for (const name of ['admin123', 'bad word', 'politics123', 'Drift\u200b123', 'Racer<svg>', 'Falcon1234567', null, {}]) {
    assert.equal(driverName(name), '');
  }
});

test('account credentials, duplicates, session revocation and guest-only fallback', async () => {
  let row;
  const db = { async query(sql, args) {
    if (sql.startsWith('INSERT')) {
      if (row) return { rows: [] };
      const [name, salt, digest] = args;
      row = { name, salt, digest, score: 0 };
    }
    return { rows: row ? [row] : [] };
  }};
  const accounts = new Accounts(db);
  async function request(action, password = 'test-only-password', token = '') {
    const req = Readable.from([JSON.stringify({ name: 'Turbo 888', password })]);
    req.socket = { remoteAddress: 'localhost' };
    req.headers = { 'content-type': 'application/json', authorization: 'Bearer ' + token };
    return accounts.handle(req, { setHeader() {} }, action, (_, status, body) => ({status, body}));
  }
  const created = await request('register');
  assert.equal(created.status, 200);
  assert.equal(created.body.digest, undefined);
  assert.notEqual(row.digest, 'test-only-password');
  assert.equal((await request('register')).status, 409);
  assert.equal((await request('login', 'wrong-password')).status, 401);
  assert.equal((await request('login')).status, 200);
  assert.equal(accounts.session(created.body.token), row.name);
  await request('logout', undefined, created.body.token);
  assert.equal(accounts.session(created.body.token), null);
  accounts.db = null;
  assert.equal((await request('register')).status, 503);
});
