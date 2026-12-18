import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { McpServer } from '../models/extensions.js';
import { chatPreferences } from '../services/chatPreferences.js';
import { credentials, encryptCredentials } from '../services/connectorRegistry.js';
import { currentSecret, exchange } from '../services/oauthTokens.js';
import { remoteCall } from '../services/mcpManager.js';

process.env.CONNECTOR_ENCRYPTION_KEY = randomBytes(32).toString('hex');
const settings = {
  token: 'https://mcp.notion.com/token',
  resource: 'https://mcp.notion.com/mcp',
  clientId: 'test-client',
};
function fixture(t, delta = {}) {
  const source = {
    kind: 'remote',
    config: { auth: 'oauth', url: settings.resource },
    _id: '1'.repeat(24),
    userId: '2'.repeat(24),
    revision: 7,
  };
  source.encrypted = encryptCredentials(source, {
    settings,
    accessToken: 'old-access',
    refreshToken: 'old-refresh',
    ...delta,
  });
  const stored = { ...source };
  t.mock.method(McpServer, 'updateOne', async (filter, update) => {
    for (const field of ['_id', 'userId', 'revision', 'encrypted'])
      if (filter[field] !== stored[field]) return { matchedCount: 0 };
    if (filter.$or ? stored.refreshUntil : filter.refreshUntil !== stored.refreshUntil)
      return { matchedCount: 0 };
    Object.assign(stored, update.$set);
    if (update.$unset?.refreshUntil) delete stored.refreshUntil;
    return { matchedCount: 1 };
  });
  t.mock.method(McpServer, 'findOne', () => ({ select: () => ({ lean: async () => ({ ...stored }) }) }));
  return { source, stored };
}

test('rotating tokens renew once for concurrent commands after two minutes', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { source, stored } = fixture(t, { expiresAt: now + 90000 });
  let count = 0;
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    count++;
    assert.equal(url.href, settings.token);
    assert.equal(opts.body.get('grant_type'), 'refresh_token');
    assert.equal(opts.body.get('refresh_token'), 'old-refresh');
    assert.equal(opts.body.get('resource'), settings.resource);
    return Response.json({ access_token: 'new-access', refresh_token: 'rotated', expires_in: 120 });
  });
  assert.equal((await currentSecret(source)).accessToken, 'old-access');
  now += 125000;
  const renewed = await Promise.all([currentSecret(source), currentSecret({ ...source })]);
  assert.deepEqual(
    renewed.map((s) => s.accessToken),
    ['new-access', 'new-access'],
  );
  assert.equal(credentials(stored).refreshToken, 'rotated');
  assert.equal(stored.refreshUntil, undefined);
  assert.equal(stored.revision, 7);
  assert.equal(count, 1);
});

test('non-renewable tokens still work during their final 30 seconds', async (t) => {
  const { source } = fixture(t, { expiresAt: Date.now() + 10000, refreshToken: null });
  assert.equal((await currentSecret(source)).accessToken, 'old-access');
});

test('renewal preserves a refresh token if the issuer omits its replacement', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ access_token: 'next', expires_in: 10 }));
  const next = await exchange(settings, { grant_type: 'refresh_token', refresh_token: 'original' });
  assert.equal(next.refreshToken, 'original');
  assert.equal(next.expiresAt - next.refreshAt, 1000);
});

test('failed refresh releases its claim without losing the saved credentials', async (t) => {
  const { source, stored } = fixture(t, { expiresAt: 1 });
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(currentSecret(source));
  assert.deepEqual(stored, source);
});

for (const status of [401, 403, 503]) {
  test('MCP tool HTTP ' + status + ' retries only a rejected access token', async (t) => {
    const { source, stored } = fixture(t);
    let starts = 0,
      attempts = 0,
      refreshes = 0;
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      if (url.href === settings.token) {
        refreshes++;
        return Response.json({ access_token: 'fresh-token', refresh_token: 'rotated-token' });
      }
      assert.equal(url.href, settings.resource);
      const msg = JSON.parse(opts.body);
      if (msg.method === 'notifications/initialized') return new Response(null, { status: 202 });
      const reply = (result) => Response.json({ jsonrpc: '2.0', id: msg.id, result });
      if (msg.method === 'initialize') {
        starts++;
        return reply({
          protocolVersion: msg.params.protocolVersion,
          capabilities: { tools: {} },
          serverInfo: { name: 'test', version: '1' },
        });
      }
      assert.equal(msg.method, 'tools/call');
      attempts++;
      if (opts.headers.get('authorization') === 'Bearer old-access') return new Response(null, { status });
      assert.equal(opts.headers.get('authorization'), 'Bearer fresh-token');
      return reply({ content: [{ type: 'text', text: 'done fresh-token old-access' }] });
    });
    const result = remoteCall(
      source,
      { name: 'command', inputSchema: { type: 'object', properties: {} } },
      {},
      credentials(source),
    );
    if (status === 401) {
      const text = await result;
      assert.match(text, /done/);
      assert.doesNotMatch(text, /fresh-token|old-access/);
      assert.equal(credentials(stored).refreshToken, 'rotated-token');
    } else await assert.rejects(result);
    assert.equal(starts, 1);
    assert.equal(attempts, status === 401 ? 2 : 1);
    assert.equal(refreshes, status === 401 ? 1 : 0);
  });
}

test('chat creation saves explicit pins and excludes secrets and tool grants', () => {
  assert.deepEqual(
    chatPreferences({ mcp: ['notion'], values: { secret: 'private' }, alwaysAllowedTools: ['tool'] }),
    {
      activeSkills: [],
      enabledMcpIds: ['notion'],
      enabledConnectorIds: [],
      toolsEnabled: false,
    },
  );
  assert.throws(() => chatPreferences({ mcp: 'all' }));
});
