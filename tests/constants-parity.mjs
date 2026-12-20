import assert from 'node:assert/strict';
import test from 'node:test';
import {
  THEMES as CLIENT_THEMES,
  GAME_MODES as CLIENT_MODES,
  VEHICLE_IDS as CLIENT_VEHICLES,
} from '../client/src/shared/Constants.js';
import {
  THEMES as SERVER_THEMES,
  GAME_MODES as SERVER_MODES,
  VEHICLE_IDS as SERVER_VEHICLES,
} from '../server/src/shared/Constants.js';

test('client and server share identical theme IDs', () => {
  const clientIds = Object.keys(CLIENT_THEMES).sort();
  const serverIds = Object.values(SERVER_THEMES).sort();
  assert.deepEqual(clientIds, serverIds);
});

test('client and server share identical game mode IDs', () => {
  const clientIds = Object.keys(CLIENT_MODES).sort();
  const serverIds = Object.values(SERVER_MODES).sort();
  assert.deepEqual(clientIds, serverIds);
});

test('client and server share identical vehicle IDs', () => {
  const clientIds = [...CLIENT_VEHICLES].sort();
  const serverIds = Object.values(SERVER_VEHICLES).sort();
  assert.deepEqual(clientIds, serverIds);
});
