import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { appAvailability, appConfig, appKey, returnOrigin } from '../services/appDirectory.js';
import { prepareSource } from '../services/sourceStore.js';
import { credentials } from '../services/connectorRegistry.js';
import { callback, appReturn, completeApp, startOAuth } from '../services/oauth.js';
import { Connector, McpServer, OAuthAttempt } from '../models/extensions.js';

process.env.CONNECTOR_ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.CONNECTOR_GITHUB_CLIENT_ID = 'test-id';
process.env.CONNECTOR_GITHUB_CLIENT_SECRET = 'test-secret';
process.env.PUBLIC_APP_URL = 'https://chat.example.org';
process.env.PUBLIC_API_URL = 'https://api.example.org';
const userId = '1'.repeat(24),
  origin = process.env.PUBLIC_APP_URL;

function attempts(t) {
  let row;
  t.mock.method(OAuthAttempt, 'create', async (data) => {
    row = { ...data, _id: 'attempt' };
  });
  const lookup = (filter, consume) => ({
    lean: async () => {
      if (
        !row ||
        filter.state !== row.state ||
        row.expiresAt <= filter.expiresAt.$gt ||
        (filter.userId && filter.userId !== String(row.userId))
      )
        return null;
      const current = row;
      if (consume) row = null;
      return current;
    },
  });
  t.mock.method(OAuthAttempt, 'findOne', (filter) => lookup(filter, false));
  t.mock.method(OAuthAttempt, 'findOneAndDelete', (filter) => lookup(filter, true));
  t.mock.method(OAuthAttempt, 'deleteOne', async () => {
    row = null;
  });
}
async function begin(key) {
  const source = prepareSource(appConfig(key), userId);
  return new URL(await startOAuth(source, { create: true, key, origin })).searchParams;
}

test('directory pins app origins and exposes only availability flags', () => {
  assert.equal(returnOrigin(origin), origin);
  assert.throws(() => returnOrigin('https://untrusted.example'));
  assert.throws(() => appConfig('__proto__'));
  const ready = appAvailability();
  assert.ok(ready.github && ready.linear);
  assert.ok(Object.values(ready).every((x) => typeof x === 'boolean'));
  for (const id of Object.keys(ready)) assert.equal(appKey(prepareSource(appConfig(id), userId)), id);
  const source = appConfig('linear');
  source.config.oauth = { authorize: 'https://example.org' };
  assert.equal(appKey(source), undefined);
});

test('new OAuth app saves only after browser return and owner confirmation, no replay', async (t) => {
  attempts(t);
  let saved;
  t.mock.method(Connector.prototype, 'save', async function () {
    saved = this;
    return this;
  });
  const params = await begin('github');
  const state = params.get('state');
  assert.equal(params.get('redirect_uri'), origin.replace('chat', 'api') + '/api/extensions/oauth/callback');
  assert.equal(params.get('client_id'), 'test-id');
  assert.equal(params.get('code_challenge_method'), 'S256');
  const redirect = new URL(await appReturn({ state, code: 'sample-code' }));
  assert.equal(redirect.origin, origin);
  assert.equal(redirect.pathname, '/connection.html');
  assert.ok(!redirect.href.includes('sample-code'));
  assert.equal(saved, undefined);
  const receipt = new URLSearchParams(redirect.hash.slice(1)).get('result');
  await assert.rejects(completeApp('2'.repeat(24), receipt));
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    assert.equal(url.origin, 'https://github.com');
    assert.equal(body.get('code'), 'sample-code');
    assert.equal(
      createHash('sha256').update(body.get('code_verifier')).digest('base64url'),
      params.get('code_challenge'),
    );
    return Response.json({ access_token: 'token-never-public' });
  });
  const app = await completeApp(userId, receipt);
  assert.equal(app.enabled, true);
  assert.equal(app.policy, 'ask_all');
  assert.equal(app.hasSecret, true);
  assert.equal(credentials(saved).accessToken, 'token-never-public');
  assert.doesNotMatch(JSON.stringify(app), /test-secret|token-never-public|encrypted/);
  await assert.rejects(completeApp(userId, receipt));
});
test('declined authorization leaves no reusable attempt', async (t) => {
  attempts(t);
  const state = (await begin('github')).get('state');
  const redirect = new URL(await appReturn({ state }));
  assert.equal(new URLSearchParams(redirect.hash.slice(1)).get('result'), '');
  await assert.rejects(appReturn({ state, code: 'late-code' }));
});
test('Linear registers with PKCE and discovers MCP tools on completion', async (t) => {
  attempts(t);
  const issuer = 'https://mcp.linear.app';
  const resource = issuer + '/mcp';
  let discovered = false;
  t.mock.method(McpServer.prototype, 'save', async function () {
    return this;
  });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url.origin, issuer);
    switch (url.pathname) {
      case '/.well-known/oauth-protected-resource/mcp':
        return Response.json({ resource, authorization_servers: [issuer] });
      case '/.well-known/oauth-authorization-server':
        return Response.json({
          issuer,
          authorization_endpoint: issuer + '/authorize',
          registration_endpoint: issuer + '/register',
          token_endpoint: issuer + '/token',
          code_challenge_methods_supported: ['S256'],
        });
      case '/register':
        assert.equal(JSON.parse(opts.body).token_endpoint_auth_method, 'none');
        return Response.json({ client_id: 'linear-client' });
      case '/token':
        assert.equal(opts.body.get('resource'), resource);
        return Response.json({ access_token: 'linear-token-test' });
      case '/mcp': {
        assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer linear-token-test');
        const msg = JSON.parse(opts.body);
        if (msg.method === 'notifications/initialized') return new Response(null, { status: 202 });
        let result;
        if (msg.method === 'initialize')
          result = {
            protocolVersion: msg.params.protocolVersion,
            capabilities: { tools: {} },
            serverInfo: { name: 'mock', version: '1' },
          };
        else if (msg.method === 'tools/list') {
          discovered = true;
          result = { tools: [{ name: 'list_issues', inputSchema: { type: 'object', properties: {} } }] };
        } else throw new Error('unexpected call');
        return Response.json({ jsonrpc: '2.0', id: msg.id, result });
      }
      default:
        throw new Error('Unexpected service');
    }
  });
  const params = await begin('linear');
  const state = params.get('state');
  assert.equal(params.get('client_id'), 'linear-client');
  const redirect = new URL(await appReturn({ state, code: 'sample' }));
  const result = await completeApp(userId, new URLSearchParams(redirect.hash.slice(1)).get('result'));
  assert.ok(discovered);
  assert.equal(result.catalog.tools[0].name, 'list_issues');
  assert.equal(result.status, 'connected');
});

test('development callback stays local and production uses the configured public API', () => {
  const original = process.env.PUBLIC_API_URL;
  const env = process.env.NODE_ENV;
  try {
    delete process.env.PUBLIC_API_URL;
    process.env.NODE_ENV = 'development';
    assert.equal(
      callback('http://localhost:5173'),
      'http://localhost:' + (process.env.PORT || 8000) + '/api/extensions/oauth/callback',
    );
    process.env.NODE_ENV = 'production';
    assert.equal(new URL(callback('http://localhost:5173')).hostname, 'makechat-uf23.onrender.com');
  } finally {
    process.env.PUBLIC_API_URL = original;
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
  }
});

test('GitHub and Slack fallback credentials and token endpoint verify & encrypt secrets', async (t) => {
  const prevId = process.env.SLACK_CLIENT_ID;
  const prevSecret = process.env.SLACK_CLIENT_SECRET;
  const prevJwt = process.env.JWT_SECRET;
  process.env.SLACK_CLIENT_ID = 'slack-id';
  process.env.SLACK_CLIENT_SECRET = 'slack-secret';
  process.env.JWT_SECRET = 'test-jwt-secret';
  t.after(() => {
    if (prevId === undefined) delete process.env.SLACK_CLIENT_ID;
    else process.env.SLACK_CLIENT_ID = prevId;
    if (prevSecret === undefined) delete process.env.SLACK_CLIENT_SECRET;
    else process.env.SLACK_CLIENT_SECRET = prevSecret;
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
  });
  assert.equal(appAvailability().slack, true);

  const express = (await import('express')).default;
  const jwt = (await import('jsonwebtoken')).default;
  const { once } = await import('node:events');
  const User = (await import('../models/User.js')).default;
  const { default: extensions } = await import('../routes/extensions.js');

  t.mock.method(User, 'findById', (id) => ({
    select: () => ({ lean: async () => (id === userId ? { _id: id } : null) }),
  }));
  t.mock.method(Connector, 'findOne', () => ({ select: () => ({ lean: async () => null }) }));
  let savedDoc;
  t.mock.method(Connector.prototype, 'save', async function () {
    savedDoc = this;
    return this;
  });
  const http = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const u = String(url);
    if (u === 'https://api.github.com/user') {
      assert.equal(new Headers(opts.headers).get('authorization'), 'Bearer ghp_valid_token');
      assert.equal(new Headers(opts.headers).get('user-agent'), 'MakeChat/1.0');
      return Response.json({ login: 'octocat' });
    }
    if (u === 'https://slack.com/api/auth.test') {
      return Response.json({ ok: false, error: 'invalid_auth' });
    }
    throw new Error('Unexpected fetch: ' + u);
  });

  const app = express();
  app.use(express.json());
  app.use('/api/extensions', extensions);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api/extensions';
  const authHeader = {
    'content-type': 'application/json',
    authorization: 'Bearer ' + jwt.sign({ userId }, process.env.JWT_SECRET),
  };

  const ghRes = await http(base + '/apps/github/token', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ token: 'ghp_valid_token' }),
  });
  assert.equal(ghRes.status, 200);
  const ghJson = await ghRes.json();
  assert.equal(ghJson.account, '@octocat');
  assert.equal(ghJson.enabled, true);
  assert.equal(ghJson.hasSecret, true);
  assert.equal(credentials(savedDoc).value, 'ghp_valid_token');

  const slRes = await http(base + '/apps/slack/token', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ token: 'xoxp-bad' }),
  });
  assert.equal(slRes.status, 400);
  const slJson = await slRes.json();
  assert.match(slJson.error, /invalid_auth/);
});

test('individual Google apps share one web client with isolated tools and consent', async (t) => {
  attempts(t);
  process.env.CONNECTOR_GOOGLE_CLIENT_ID = 'google-test';
  process.env.CONNECTOR_GOOGLE_CLIENT_SECRET = 'private-google-client';
  const scopeByApp = {
    gmail: 'gmail.readonly gmail.compose',
    drive: 'drive.readonly',
    calendar: 'calendar.events',
    docs: 'documents.readonly',
    slides: 'presentations.readonly',
    sheets: 'spreadsheets.readonly',
    tasks: 'tasks',
  };
  const saved = [];
  t.mock.method(Connector.prototype, 'save', async function () {
    saved.push(this);
    return this;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://oauth2.googleapis.com/token');
    assert.equal(options.body.get('client_secret'), 'private-google-client');
    assert.ok(options.body.get('code_verifier'));
    return Response.json({ access_token: 'mock-grant', refresh_token: 'mock-renewal', expires_in: 3600 });
  });
  for (const [key, scopes] of Object.entries(scopeByApp)) {
    assert.equal(appAvailability()[key], true);
    const params = await begin(key);
    assert.equal(params.get('client_id'), 'google-test');
    assert.equal(params.get('access_type'), 'offline');
    assert.equal(
      params.get('scope'),
      scopes
        .split(' ')
        .map((s) => 'https://www.googleapis.com/auth/' + s)
        .join(' '),
    );
    assert.ok(!params.toString().includes('private-google-client'));
    const url = new URL(await appReturn({ state: params.get('state'), code: 'test' }));
    const app = await completeApp(userId, new URLSearchParams(url.hash.slice(1)).get('result'));
    assert.equal(app.provider, key);
    assert.equal(app.policy, 'ask_all');
    assert.ok(app.catalog.tools.length);
    assert.doesNotMatch(JSON.stringify(app), /mock-grant|mock-renewal|private-google-client/);
    assert.equal(credentials(saved.at(-1)).refreshToken, 'mock-renewal');
  }
  assert.equal(new Set(saved.map((s) => s.name)).size, 7);
  assert.deepEqual(
    saved[0].catalog.tools.map((t) => t.name),
    ['search_gmail', 'read_mail', 'draft_email', 'send_email'],
  );
});

test('Slack direct sign-in requests user scopes and stores the user grant over HTTPS', async (t) => {
  attempts(t);
  process.env.CONNECTOR_SLACK_CLIENT_ID = 'slack-client';
  process.env.CONNECTOR_SLACK_CLIENT_SECRET = 'slack-secret';
  assert.equal(appAvailability('http://localhost:8000/api/extensions/oauth/callback').slack, false);
  assert.equal(appAvailability('https://api.example.org/api/extensions/oauth/callback').slack, true);
  let saved;
  t.mock.method(Connector.prototype, 'save', async function () {
    saved = this;
    return this;
  });
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://slack.com/api/oauth.v2.access');
    assert.equal(options.body.get('client_id'), 'slack-client');
    assert.equal(options.body.get('redirect_uri'), callback(origin));
    return Response.json({
      ok: true,
      access_token: 'other-grant',
      authed_user: { access_token: 'user-grant' },
    });
  });
  const params = await begin('slack');
  assert.equal(params.get('scope'), null);
  assert.match(params.get('user_scope'), /search:read/);
  assert.equal(params.get('redirect_uri'), callback(origin));
  const url = new URL(await appReturn({ state: params.get('state'), code: 'ok' }));
  await completeApp(userId, new URLSearchParams(url.hash.slice(1)).get('result'));
  assert.equal(credentials(saved).accessToken, 'user-grant');
});

test('Google actions route to the intended API, format Gmail and keep document text readable', async (t) => {
  const { executeAction, actionsFor } = await import('../services/connectorRegistry.js');
  let request, response;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    request = { url, options };
    assert.equal(options.headers.authorization, 'Bearer fake-google-key');
    return Response.json(response);
  });
  const run = (key, name, args, fixture = {}) => {
    const source = prepareSource(appConfig(key), userId);
    const action = actionsFor(source).find((tool) => tool.name === name);
    assert.equal(action.readOnly, action.method === 'GET');
    response = fixture;
    return executeAction(source, action, args, { accessToken: 'fake-google-key' });
  };
  const message = { to: 'test@example.org', subject: 'Hello', body: 'Reply' };
  await run('gmail', 'draft_email', message);
  assert.equal(request.url.href, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts');
  const draft = JSON.parse(request.options.body);
  assert.match(Buffer.from(draft.message.raw, 'base64url').toString(), /Subject: Hello/);
  await assert.rejects(run('gmail', 'send_email', { ...message, to: 'a\r\nBcc: b' }), /recipient/);
  const data = Buffer.from('Meeting at noon').toString('base64url');
  const read = await run(
    'gmail',
    'read_mail',
    { id: 'mail1' },
    { payload: { parts: [{ mimeType: 'text/plain', body: { data } }] } },
  );
  assert.match(read, /Meeting at noon/);
  await run('drive', 'read_doc', { id: 'doc' });
  assert.equal(request.url.searchParams.get('mimeType'), 'text/plain');
  await run('calendar', 'list_events', {});
  assert.equal(request.url.pathname, '/calendar/v3/calendars/primary/events');
  const text = { textRun: { content: 'Hello everyone' } };
  assert.match(await run('docs', 'read_document', { documentId: 'abc' }, { tabs: [text] }), /Hello everyone/);
  assert.equal(request.url.host, 'docs.googleapis.com');
  assert.match(
    await run('slides', 'read_presentation', { presentationId: 'abc' }, { slides: [text] }),
    /Hello everyone/,
  );
  assert.equal(request.url.host, 'slides.googleapis.com');
  await run('sheets', 'read_cells', { spreadsheetId: 'abc', range: 'Sheet1!A1:B9' });
  assert.equal(request.url.pathname, '/v4/spreadsheets/abc/values/Sheet1!A1%3AB9');
  await run('tasks', 'create_task', { tasklist: 'one', title: 'Follow up' });
  assert.equal(request.url.href, 'https://tasks.googleapis.com/tasks/v1/lists/one/tasks');
  assert.deepEqual(JSON.parse(request.options.body), { title: 'Follow up' });
});

test('local Google connector reuses the login redirect and exchanges with the exact same URI', async (t) => {
  attempts(t);
  const keys = [
    'NODE_ENV',
    'PUBLIC_API_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'CONNECTOR_GOOGLE_CLIENT_ID',
    'CONNECTOR_GOOGLE_CLIENT_SECRET',
  ];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  t.after(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  process.env.NODE_ENV = 'development';
  delete process.env.PUBLIC_API_URL;
  delete process.env.CONNECTOR_GOOGLE_CLIENT_ID;
  delete process.env.CONNECTOR_GOOGLE_CLIENT_SECRET;
  process.env.GOOGLE_CLIENT_ID = 'shared-client';
  process.env.GOOGLE_CLIENT_SECRET = 'shared-secret';
  const origin = 'http://localhost:5173';
  const start = async (key) =>
    new URL(await startOAuth(prepareSource(appConfig(key), userId), { key, origin, create: true }))
      .searchParams;
  const expected = origin + '/auth/google/callback';
  for (const key of ['google', 'drive', 'calendar', 'tasks', 'docs', 'slides', 'sheets', 'gmail']) {
    const params = await start(key);
    assert.equal(params.get('redirect_uri'), expected);
    assert.match(params.get('state'), /^mcx\.[A-Za-z0-9_-]{43}$/);
  }
  const params = await start('gmail');
  const state = params.get('state');
  const returned = new URL(await appReturn({ state, code: 'one-time-code' }));
  assert.equal(returned.origin, origin);
  assert.equal(returned.pathname, '/connection.html');
  assert.ok(!returned.href.includes('one-time-code'));
  const hash = new URLSearchParams(returned.hash.slice(1));
  assert.equal(hash.get('state'), state);
  t.mock.method(Connector.prototype, 'save', async function () {
    return this;
  });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url.href, 'https://oauth2.googleapis.com/token');
    assert.equal(opts.body.get('redirect_uri'), expected);
    assert.equal(opts.body.get('code'), 'one-time-code');
    assert.equal(opts.body.get('client_id'), 'shared-client');
    assert.ok(opts.body.get('code_verifier'));
    return Response.json({ access_token: 'test-grant' });
  });
  assert.equal((await completeApp(userId, hash.get('result'))).provider, 'gmail');
  await assert.rejects(completeApp(userId, hash.get('result')));
  const normal = await start('github');
  assert.equal(normal.get('redirect_uri'), callback(origin));
  assert.ok(!normal.get('state').includes('.'));
  process.env.CONNECTOR_GOOGLE_CLIENT_ID = 'dedicated-client';
  process.env.CONNECTOR_GOOGLE_CLIENT_SECRET = 'dedicated-secret';
  assert.equal((await start('gmail')).get('redirect_uri'), callback(origin));
  delete process.env.CONNECTOR_GOOGLE_CLIENT_ID;
  delete process.env.CONNECTOR_GOOGLE_CLIENT_SECRET;
  process.env.NODE_ENV = 'production';
  assert.equal(
    (await start('gmail')).get('redirect_uri'),
    'https://makechat-uf23.onrender.com/api/extensions/oauth/callback',
  );
});
