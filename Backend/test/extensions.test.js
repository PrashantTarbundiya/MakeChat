import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
import express from 'express';
import { once } from 'node:events';
import { seal, unseal, scrub, digest } from '../utils/crypto.js';
import { destination, publicAddress, guardedFetch } from '../utils/ssrfGuard.js';
import { compile, parseSkill, exportSkill, resolveSkills } from '../services/skillResolver.js';
import { openApi } from '../services/importers.js';
import { prepareSource, publicSource, blueprint } from '../services/sourceStore.js';
import { actionsFor, credentials, executeAction } from '../services/connectorRegistry.js';
import { tableName } from '../services/customDb.js';
import { parseMcpConfig, discover, remoteCall } from '../services/mcpManager.js';
import { transform } from '../services/transform.js';
import { mentions, needsApproval, claimApproval, pause, runExtensions } from '../services/toolRunner.js';
import { routeTools, canPlan } from '../services/planner.js';
import { PendingToolApproval, ToolExecutionLog, McpServer, Skill, Connector } from '../models/extensions.js';
import Chat from '../models/Chat.js';
import hosted from '../routes/hostedMcp.js';
import { optionalAuthenticate } from '../middleware/optionalAuth.js';

const userId = 'a'.repeat(24),
  chatId = 'b'.repeat(24);
process.env.CONNECTOR_ENCRYPTION_KEY = randomBytes(32).toString('hex');
async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  process.env.ALLOW_PRIVATE_MCP_URLS = 'true';
  process.env.NODE_ENV = 'development';
  t.after(() => {
    server.closeAllConnections();
    server.close();
    delete process.env.ALLOW_PRIVATE_MCP_URLS;
    process.env.NODE_ENV = 'test';
  });
  return 'http://127.0.0.1:' + server.address().port;
}

test('vault authenticates owner, revision-independent context, key and ciphertext', () => {
  const data = { value: 'never-return-this' };
  const encrypted = seal(data, userId);
  assert.deepEqual(unseal(encrypted, userId), data);
  assert.throws(() => unseal(encrypted, chatId));
  const bytes = Buffer.from(encrypted, 'base64');
  bytes[30] ^= 1;
  assert.throws(() => unseal(bytes.toString('base64'), userId));
  assert.ok(!scrub('Bearer token and never-return-this', data).includes(data.value));
  assert.ok(Buffer.byteLength(scrub('📀'.repeat(30000))) <= 16384);
});

test('destination rules reject special networks, non-HTTPS and userinfo', () => {
  for (const address of [
    '127.0.0.1',
    '10.1.2.3',
    '172.18.1.9',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    '::ffff:127.0.0.1',
    'fe80::1',
    'fc00::1',
    '0.0.0.0',
  ])
    assert.equal(publicAddress(address), false);
  for (const url of ['https://127.0.0.1', 'https://[::1]/', 'http://example.org', 'https://x@example.org'])
    assert.throws(() => destination(url));
  assert.ok(publicAddress('8.8.8.8'));
});

test('skills import, compile and export without implicit privileges', () => {
  const s = parseSkill(
    '---\nname: Release\nvariables:\n  - key: repo\n    defaultValue: demo\nbindings: [a]\nenabledByDefault: true\n---\nSummarize {{repo}}',
  );
  assert.equal(s.enabledByDefault, false);
  assert.deepEqual(s.bindings, []);
  assert.equal(compile(s), 'Summarize demo');
  assert.equal(
    resolveSkills([s], '/release', { includes: () => false }, { repo: 'docs' }).instructions,
    'Summarize docs',
  );
  assert.deepEqual(parseSkill(exportSkill(s)), s);
});

test('OpenAPI importer derives required parameters and write intent', () => {
  const { actions } = openApi(
    'openapi: 3.0.1\npaths:\n  "/items/{id}":\n    get:\n      parameters:\n        - {in: path, name: id, schema: {type: integer}}\n    post: {}',
  );
  assert.deepEqual(actions[0].inputSchema.required, ['id']);
  assert.equal(actions[0].readOnly, true);
  assert.equal(actions[1].readOnly, false);
});

test('database and stdio access require approved profiles', () => {
  assert.equal(tableName('order_items'), 'order_items');
  assert.throws(() => tableName('two names'));
  assert.throws(() => parseMcpConfig({ mcpServers: { unregistered: { command: 'node' } } }, userId));
  assert.throws(() =>
    prepareSource({ name: 'db', kind: 'database', config: { profile: 'missing' } }, userId),
  );
});

test('transform has no Node bindings or network and is bounded', async () => {
  const result = await transform('return [input.a * 2,typeof process,typeof fetch,typeof require]', { a: 3 });
  assert.deepEqual(result, [6, 'undefined', 'undefined', 'undefined']);
  await assert.rejects(transform('while(true){}', {}));
});

test('test action, vault redaction, signed webhook and redirect blocking', async (t) => {
  const app = express();
  app.use(express.json());
  let signature;
  app.get('/item/:id', (req, res) => res.json({ item: req.params.id, key: req.headers['x-key'] }));
  app.post('/hook', (req, res) => {
    signature = req.get('X-MakeChat-Signature');
    res.json({ ok: true });
  });
  app.get('/redirect', (_, res) => res.redirect('/item/1'));
  const url = await listen(t, app);
  const source = prepareSource(
    {
      name: 'local',
      kind: 'rest',
      config: {
        url,
        auth: 'header',
        keyName: 'X-Key',
        actions: [
          {
            name: 'read',
            path: '/item/{{id}}',
            readOnly: true,
            inputSchema: { type: 'object', properties: { id: { type: 'string' } } },
          },
        ],
      },
      credentials: { value: 'private-text' },
    },
    userId,
  );
  const value = await executeAction(source, actionsFor(source)[0], { id: 'sample' }, credentials(source));
  assert.match(value, /sample/);
  assert.ok(!value.includes('private-text'));
  assert.ok(!JSON.stringify(publicSource(source)).includes('private-text'));
  assert.ok(!JSON.stringify(blueprint(source)).includes('private-text'));
  const hook = prepareSource(
    {
      kind: 'webhook',
      name: 'receiver',
      config: {},
      credentials: { value: url + '/hook', signingKey: 'sample-key' },
    },
    userId,
  );
  await executeAction(hook, actionsFor(hook)[0], { payload: { item: 1 } }, credentials(hook));
  assert.equal(signature, createHmac('sha256', 'sample-key').update('{"item":1}').digest('hex'));
  await assert.rejects(guardedFetch(url + '/redirect'));
  await assert.rejects(async () => (await guardedFetch(url + '/item/value', {}, 3)).text());
});

test('hosted MCP round trip over Streamable HTTP only exposes opted-in reads', async (t) => {
  const source = prepareSource(
    {
      kind: 'hosted',
      name: 'studio',
      enabled: true,
      config: {
        actions: [
          { name: 'sum', code: 'return input.x+input.y;' },
          { name: 'write', method: 'POST', path: '/submit', readOnly: true },
        ],
        url: 'https://example.org',
        resources: [{ name: 'notes', text: 'hello' }],
        prompts: [{ name: 'intro', text: 'Hi {{name}}' }],
      },
    },
    userId,
  ).toObject();
  const token = 'mc_mcp_test';
  t.mock.method(McpServer, 'findOne', (filter) => ({
    select: () => ({
      lean: () => (filter.tokenHash === digest(token) && filter.enabled && filter.exposed ? source : null),
    }),
  }));
  const app = express();
  app.use(express.json());
  app.use('/host', hosted);
  const url = await listen(t, app);
  const remote = { kind: 'remote', config: { auth: 'bearer', url: url + '/host/' + source._id } };
  const secret = { value: token };
  const catalog = await discover(remote, secret);
  assert.deepEqual(
    catalog.tools.map((t) => t.name),
    ['sum'],
  );
  assert.equal(catalog.resources[0].name, 'notes');
  assert.equal(catalog.prompts[0].name, 'intro');
  const [prompt, resource] = mentions({ ...remote, name: 'demo', catalog }, '/demo-intro @demo-notes', {
    name: 'Taylor',
  }).reverse();
  assert.match(await remoteCall(remote, prompt.tool, prompt.args, secret), /Hi Taylor/);
  assert.match(await remoteCall(remote, resource.tool, resource.args, secret), /hello/);
  assert.match(await remoteCall(remote, catalog.tools[0], { x: 1, y: 2 }, secret), /3/);
  await assert.rejects(discover(remote, { value: 'invalid-token' }));
});

test('planner limits, no tools for media and policy checks', () => {
  assert.equal(canPlan('flux-tts'), false);
  const tools = Array.from({ length: 100 }, (_, i) => ({
    name: 'action' + i,
    description: i === 90 ? 'specific' : 'other',
  }));
  const selection = routeTools(tools, 'specific');
  assert.equal(selection.length, 15);
  assert.equal(selection[0].name, 'action90');
  assert.ok(needsApproval({ policy: 'ask_write' }, { readOnly: false }, []));
  assert.ok(!needsApproval({ policy: 'ask_write' }, { readOnly: true }, []));
});

test('guest identity ignores body and malformed auth never falls back to guest', async () => {
  const req = { body: { userId }, headers: {} };
  let count = 0;
  await optionalAuthenticate(req, {}, () => count++);
  assert.equal(req.userId, undefined);
  req.headers.authorization = 'Bearer invalid';
  let status;
  await optionalAuthenticate(
    req,
    {
      status: (s) => {
        status = s;
        return { json() {} };
      },
    },
    () => count++,
  );
  assert.equal(status, 401);
  assert.equal(count, 1);
});

test('encrypted approval expires, is tenant scoped, and resumes exactly once', async (t) => {
  let row;
  const events = [];
  const res = {
    write: (text) => events.push(text),
    end: (text) => events.push(text),
    status(n) {
      this.code = n;
      return this;
    },
    json() {},
  };
  const source = prepareSource(
    {
      name: 'demo',
      kind: 'hosted',
      enabled: true,
      config: { actions: [{ name: 'echo', code: 'return input.value;' }] },
    },
    userId,
  ).toObject();
  t.mock.method(PendingToolApproval.prototype, 'save', async function () {
    row = this.toObject();
  });
  t.mock.method(PendingToolApproval, 'findOneAndDelete', (filter) => ({
    lean: async () => {
      if (
        row &&
        String(row._id) === filter._id &&
        String(row.userId) === filter.userId &&
        row.expiresAt > filter.expiresAt.$gt
      ) {
        const result = row;
        row = null;
        return result;
      }
      return null;
    },
  }));
  t.mock.method(ToolExecutionLog, 'create', async () => {});
  const query = (value) => ({ select: () => ({ lean: async () => value }) });
  t.mock.method(Chat, 'findOne', () => query({ alwaysAllowedTools: [] }));
  t.mock.method(Skill, 'find', () => query([]));
  t.mock.method(Connector, 'find', () => query([]));
  t.mock.method(Connector, 'findOne', () => query(null));
  t.mock.method(McpServer, 'find', () => query([source]));
  t.mock.method(McpServer, 'findOne', () => query(source));
  const body = { chatId, message: 'hello', model: 'gpt-oss' };
  const create = () =>
    pause({
      req: { userId, body },
      res,
      source,
      tool: source.catalog.tools[0],
      args: { value: 'expected' },
      state: { allowed: [], round: 0, results: [], queue: [] },
    });
  await create();
  assert.match(events[0], /toolApprovalRequired/);
  assert.ok(!row.payload.includes('expected'));
  const claim = async (owner, approvalId, decision = 'approve') => {
    const req = { userId: owner, body: { approvalId, decision, args: { value: 'changed' } } };
    let done = false;
    await claimApproval(req, res, () => {
      done = true;
    });
    return done ? req : null;
  };
  const id = String(row._id);
  assert.equal(await claim(chatId, id), null);
  const valid = await claim(userId, id);
  assert.equal(await claim(userId, id), null);
  const result = await runExtensions(valid, res, 'sample', new AbortController().signal);
  assert.match(result.context, /expected/);
  assert.doesNotMatch(result.context, /changed/);
  await create();
  const denied = await claim(userId, String(row._id), 'deny');
  assert.match((await runExtensions(denied, res, 'sample', new AbortController().signal)).context, /denied/);
  await create();
  row.expiresAt = new Date(0);
  assert.equal(await claim(userId, String(row._id)), null);
});
