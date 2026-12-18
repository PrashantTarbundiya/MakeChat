import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expireSession, saveSession } from '../src/utils/session.js';

test('a stale 401 cannot clear a newer login and a current 401 redirects once', (t) => {
  const storage = new Map();
  const redirects = [];
  const store = {
    getItem: (k) => storage.get(k),
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  globalThis.window = { location: { replace: (url) => redirects.push(url) } };
  t.after(() => {
    delete globalThis.localStorage;
    delete globalThis.window;
  });
  assert.throws(() => saveSession({ user: {} }));
  saveSession({ user: { id: 'id' }, token: 'current' });
  expireSession('old');
  assert.equal(storage.get('token'), 'current');
  expireSession('current');
  expireSession('current');
  assert.equal(storage.size, 0);
  assert.deepEqual(redirects, ['/login']);
});
