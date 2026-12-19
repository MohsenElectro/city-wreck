import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { Activity } from '../server/src/storage/Activity.js';

test('admin list is private, excludes bots and rejects a revoked session', async () => {
  const service = new Activity({ query: async () => ({ rows: [] }) },
    createHash('sha256').update('test-only').digest('hex'));
  const rooms = { rooms: new Map([[1, { state: 'active', players: new Map([
    [1, { name: 'Falcon 999' }], [2, { name: 'bot', isBot: true }]
  ]) }]]) };
  function send(action, token = '', password = '') {
    const req = Readable.from([JSON.stringify({ name: 'CityWreckAdmin', password })]);
    req.headers = { 'content-type': 'application/json', authorization: 'Bearer ' + token };
    req.socket = { remoteAddress: 'localhost' };
    return service.handle(req, { setHeader() {} }, '/api/admin/' + action, {}, rooms,
      (_, status, body) => ({ status, body }));
  }
  assert.equal((await send('list')).status, 401);
  assert.equal((await send('login', '', 'invalid')).status, 401);
  const { token } = (await send('login', '', 'test-only')).body;
  assert.deepEqual((await send('list', token)).body.active, ['Falcon 999']);
  await send('logout', token);
  assert.equal((await send('list', token)).status, 401);
});
