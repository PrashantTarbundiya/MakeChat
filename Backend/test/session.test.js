import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Chat from '../models/Chat.js';

test('workspace imports first, then password and Google sessions survive history and reload', async (t) => {
  // Simulate the startup order that used to capture an unset signing secret.
  await import('../routes/workspace.js');
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.GOOGLE_CLIENT_ID = 'fixture.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'fixture-only';
  process.env.FRONTEND_URL = 'http://localhost:5173';
  const { default: auth } = await import('../routes/auth.js');
  const { default: chat } = await import('../routes/chat.js');
  const user = {
    _id: new User()._id,
    name: 'Test',
    email: 'test@example.test',
    googleId: 'account',
    comparePassword: async (p) => p === 'correct',
  };
  Object.defineProperty(User.db, 'readyState', { value: 1, configurable: true });
  t.after(() => {
    delete User.db.readyState;
  });
  t.mock.method(User, 'findOne', async () => user);
  let unavailable = false;
  t.mock.method(User, 'findById', () => ({
    select: () => ({
      lean: async () => {
        if (unavailable) throw Error('Unavailable');
        return user;
      },
    }),
  }));
  t.mock.method(Chat, 'find', () => ({
    sort: () => ({ select: () => ({ lean: () => ({ limit: async () => [] }) }) }),
  }));
  t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async (options) => {
    assert.equal(options.audience, process.env.GOOGLE_CLIENT_ID);
    if (options.idToken !== 'valid') throw Error('Invalid');
    return { getPayload: () => ({ email: user.email, sub: user.googleId, email_verified: true }) };
  });
  let exchanges = 0;
  t.mock.method(OAuth2Client.prototype, 'getToken', async function (code) {
    exchanges++;
    if (typeof code === 'object') {
      assert.equal(this.redirectUri, 'http://localhost:5173/auth/google/callback');
      assert.equal(code.codeVerifier, 'x'.repeat(43));
      assert.equal(code.code, 'redirect');
      return { tokens: { id_token: 'valid' } };
    }
    assert.equal(this.redirectUri, 'http://localhost:5173');
    assert.equal(code, 'single-use');
    return { tokens: { id_token: 'valid' } };
  });
  const app = express();
  app.use(express.json());
  app.use('/auth', auth);
  app.use('/chat', chat);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const host = 'http://127.0.0.1:' + server.address().port;
  const login = (method, body, headers = {}) =>
    fetch(host + '/auth/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const history = async (token) =>
    (await fetch(host + '/chat/history?limit=40', { headers: { authorization: 'Bearer ' + token } })).status;
  const email = await login('login', { email: user.email, password: 'correct' });
  assert.equal(email.status, 200);
  const { token } = await email.json();
  assert.equal(await history(token), 200);
  assert.equal(await history(token), 200);
  assert.equal((await login('login', { email: user.email, password: 'wrong' })).status, 401);
  assert.equal((await login('google', { email: user.email })).status, 400);
  assert.equal((await login('google', { credential: 'bad' })).status, 401);
  assert.equal(await history((await (await login('google', { credential: 'valid' })).json()).token), 200);
  const popup = { code: 'single-use' };
  const headers = { Origin: 'http://localhost:5173', 'X-Requested-With': 'XmlHttpRequest' };
  assert.equal((await login('google', popup, { Origin: headers.Origin })).status, 403);
  assert.equal((await login('google', popup, { ...headers, Origin: 'https://other.test' })).status, 403);
  assert.equal(exchanges, 0);
  const result = await login('google', popup, headers);
  assert.equal(result.status, 200);
  assert.equal(await history((await result.json()).token), 200);
  assert.equal(exchanges, 1);
  assert.equal((await login('google', { code: 'redirect', codeVerifier: 'bad' }, headers)).status, 400);
  const redirect = await login('google', { code: 'redirect', codeVerifier: 'x'.repeat(43) }, headers);
  assert.equal(redirect.status, 200);
  assert.equal(await history((await redirect.json()).token), 200);
  assert.equal(exchanges, 2);
  unavailable = true;
  assert.equal(await history(token), 503);
  unavailable = false;
  assert.equal(await history(token), 200);
  assert.equal(
    await history(jwt.sign({ userId: String(user._id) }, process.env.JWT_SECRET, { expiresIn: -1 })),
    401,
  );
  user.passwordChangedAt = new Date(Date.now() + 3000);
  assert.equal(await history(token), 401);
});
