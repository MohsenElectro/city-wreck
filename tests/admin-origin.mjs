import test from 'node:test';
import assert from 'node:assert/strict';
import { AdminPanel } from '../client/src/ui/AdminPanel.js';

test('admin stays on the secure game domain and pins the API to Render', async t => {
  const original = globalThis.location;
  t.after(() => { globalThis.location = original; });
  const panel = new AdminPanel({ _showPanel() { throw Error('login form'); } });
  let redirected;
  globalThis.location = { origin: 'https://game.mohsen.loc.cc', assign: value => { redirected = value; } };
  assert.throws(() => panel.open(), /login form/);
  assert.equal(redirected, undefined);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: () => ({}) }));
  await panel.request('login');
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://city-wreck-server.onrender.com/api/admin/login');
  assert.equal(fetch.mock.calls[0].arguments[1].redirect, 'error');
  location.origin = 'http://game.mohsen.loc.cc';
  panel.open();
  assert.equal(redirected, 'https://game.mohsen.loc.cc/#admin');
});
