import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { estimateTokens, modelBudget, replyTokens } from '../utils/contextBudget.js';
import { SYSTEM_PROMPT } from '../config/systemPrompt.js';
import express from 'express';
import jwt from 'jsonwebtoken';
import Chat from '../models/Chat.js';
import User from '../models/User.js';
import UserMemory from '../models/UserMemory.js';
import UsageStats from '../models/UsageStats.js';
import { Skill, Connector, McpServer, PendingToolApproval, ToolExecutionLog } from '../models/extensions.js';
import { prepareSource } from '../services/sourceStore.js';

test('authenticated multipart chat → approval → tool → final provider stream', async (t) => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.CONNECTOR_ENCRYPTION_KEY = randomBytes(32).toString('hex');
  for (const key of ['NVIDIA_API_KEY', 'GROQ_API_KEY', 'GEMINI_API', 'OPENROUTER_API_KEY', 'BYTEZ_API'])
    process.env[key] = 'stub';
  const { default: router } = await import('../routes/ai.js');
  const userId = '1'.repeat(24),
    chatId = '2'.repeat(24);
  const fake = (value) => ({ select: () => ({ lean: async () => value }) });
  const studio = prepareSource(
    {
      name: 'Test',
      kind: 'hosted',
      enabled: true,
      config: { actions: [{ name: 'double', code: 'return input.x * 2;' }] },
    },
    userId,
  ).toObject();
  t.mock.method(User, 'findById', (id) => fake(id === userId ? { _id: id } : null));
  t.mock.method(Chat, 'findOne', (query) =>
    fake(query.userId === userId ? { alwaysAllowedTools: [] } : null),
  );
  t.mock.method(Skill, 'find', () => fake([]));
  t.mock.method(Connector, 'find', () => fake([]));
  t.mock.method(Connector, 'findOne', () => fake(null));
  t.mock.method(McpServer, 'find', () => fake([studio]));
  t.mock.method(McpServer, 'findOne', () => fake(studio));
  t.mock.method(UserMemory, 'findOne', async () => null);
  t.mock.method(UsageStats, 'trackUsage', async () => {});
  t.mock.method(ToolExecutionLog, 'create', async () => {});
  let row,
    plans = 0,
    finalPrompt;
  t.mock.method(PendingToolApproval.prototype, 'save', async function () {
    row = this.toObject();
  });
  t.mock.method(PendingToolApproval, 'findOneAndDelete', (query) => ({
    lean: async () => {
      if (String(row?._id) !== query._id || query.userId !== userId) return null;
      const claimed = row;
      row = null;
      return claimed;
    },
  }));
  const http = globalThis.fetch;
  const ultraRequests = [];
  let ultraFailure = 'timeout';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (new URL(url).hostname === 'openrouter.ai') {
      const body = JSON.parse(options.body);
      ultraRequests.push(body);
      if (ultraFailure === 'timeout') throw new DOMException('upstream private data', 'TimeoutError');
      if (ultraFailure === 'rate') return new Response('upstream private data', { status: 429 });
      if (ultraFailure === 'invalid')
        return Response.json({ choices: [{ message: { tool_calls: [{ function: { name: 'bad', arguments: '{' } }] } }] });
      return Response.json({ choices: [{ message: { tool_calls: [
        { function: { name: body.tools[0].function.name, arguments: { x: 21 } } },
      ] } }] });
    }
    assert.equal(new URL(url).hostname, 'integrate.api.nvidia.com');
    const body = JSON.parse(options.body);
    if (!body.stream) {
      plans++;
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [{ function: { name: body.tools[0].function.name, arguments: '{"x":21}' } }],
            },
          },
        ],
      });
    }
    assert.equal(body.messages.filter((m) => m.role === 'system').length, 1);
    assert.equal(body.messages[0].content, SYSTEM_PROMPT);
    finalPrompt = body.messages.at(-1).content;
    return new Response('data: {"choices":[{"delta":{"content":"Done"}}]}\n\ndata: [DONE]\n\n');
  });
  const app = express();
  app.use(express.json());
  app.use('/api/ai', router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/ai/';
  const headers = { authorization: 'Bearer ' + jwt.sign({ userId }, process.env.JWT_SECRET) };
  const body = new FormData();
  for (const [k, v] of Object.entries({
    userId: '3'.repeat(24),
    chatId,
    history: '[]',
    model: 'kimi-k3',
    message: 'double 21',
    extensions: '{"tools":true}',
  }))
    body.append(k, v);
  const start = await http(url + 'chat', { method: 'POST', body, headers });
  const initial = await start.text();
  assert.match(initial, /toolApprovalRequired/);
  assert.ok(initial.endsWith('data: [DONE]\n\n'));
  assert.equal(plans, 1);
  const decision = {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ decision: 'approve', approvalId: String(row._id) }),
  };
  const response = await http(url + 'tool-confirm', decision);
  const reply = await response.text();
  assert.match(reply, /toolResult/);
  assert.match(reply, /"status":"success"/);
  assert.match(reply, /"content":"Done"/);
  assert.match(finalPrompt, /42/);
  assert.equal(plans, 2);
  assert.doesNotMatch(reply, /toolApprovalRequired/);
  assert.equal((await http(url + 'tool-confirm', decision)).status, 409);
  // No tool or secondary model may be called after a pre-approval failure.
  body.set('model', 'nemotron-super');
  body.set('fallback', '1');
  const sendUltra = async () => (await http(url + 'chat', { method: 'POST', body, headers })).text();
  const timedOut = await sendUltra();
  assert.match(timedOut, /"stage":"planning"/);
  assert.match(timedOut, /Nemotron 550B Ultra took too long/);
  assert.match(timedOut, /"retryConnector":true/);
  assert.doesNotMatch(timedOut, /vault|upstream private data|toolApprovalRequired|toolCall/);
  assert.equal(ultraRequests.length, 1);
  assert.equal(row, null);
  ultraFailure = 'rate';
  assert.match(await sendUltra(), /rate limited/);
  ultraFailure = 'invalid';
  assert.match(await sendUltra(), /invalid connector action/);
  assert.equal(row, null);
  ultraFailure = null;
  const retry = await sendUltra();
  assert.match(retry, /toolApprovalRequired/);
  assert.doesNotMatch(retry, /toolResult/);
  assert.equal(ultraRequests.length, 4);
  assert.ok(ultraRequests.every(request => request.model === 'nvidia/nemotron-3-ultra-550b-a55b:free'));
  assert.equal(plans, 2);
  const temp = new FormData();
  temp.append('temporary', '1');
  temp.append('model', 'kimi-k3');
  temp.append('message', 'remember this sample');
  temp.append('extensions', '{"tools":true}');
  const reads = UserMemory.findOne.mock.callCount();
  const tracked = UsageStats.trackUsage.mock.callCount();
  const transient = await http(url + 'chat', { method: 'POST', body: temp, headers });
  assert.match(await transient.text(), /Done/);
  assert.equal(UserMemory.findOne.mock.callCount(), reads);
  assert.equal(UsageStats.trackUsage.mock.callCount(), tracked);
  assert.equal(plans, 2);
  temp.append('chatId', chatId);
  assert.equal((await http(url + 'chat', { method: 'POST', body: temp, headers })).status, 400);
});

test('multipart chat sends one bounded instruction, preserves the latest turn and rejects oversize input locally', async (t) => {
  for (const key of ['NVIDIA_API_KEY', 'GROQ_API_KEY', 'GEMINI_API', 'OPENROUTER_API_KEY', 'BYTEZ_API'])
    process.env[key] = 'stub';
  const { default: router } = await import('../routes/ai.js');
  const app = express();
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const http = globalThis.fetch;
  const priorLimit = process.env.LLM_CONTEXT_TOKENS_KIMI_K3;
  process.env.LLM_CONTEXT_TOKENS_KIMI_K3 = '32768';
  t.after(() => {
    if (priorLimit === undefined) delete process.env.LLM_CONTEXT_TOKENS_KIMI_K3;
    else process.env.LLM_CONTEXT_TOKENS_KIMI_K3 = priorLimit;
  });
  const payloads = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const host = new URL(url).hostname;
    if (host === 'integrate.api.nvidia.com' && options.body.includes('offline test'))
      throw new Error('offline');
    assert.equal(host, options.body.includes('offline test') ? 'openrouter.ai' : 'integrate.api.nvidia.com');
    payloads.push(JSON.parse(options.body));
    return new Response('data: {"choices":[{"delta":{"content":"Done"}}]}\n\ndata: [DONE]\n\n');
  });
  const send = async (message, file) => {
    const body = new FormData();
    body.append('message', message);
    if (message === 'offline test') body.append('fallback', '1');
    body.append('model', 'kimi-k3');
    body.append(
      'history',
      JSON.stringify([
        { role: 'system', content: 'rogue' },
        { role: 'user', content: 'old' },
        { role: 'assistant', content: 'X'.repeat(200000) },
        { role: 'user', content: 'recent' },
        { role: 'assistant', content: 'reply' },
      ]),
    );
    if (file) body.append('files', new Blob([file], { type: 'text/plain' }), 'notes.txt');
    const response = await http('http://127.0.0.1:' + server.address().port + '/chat', {
      method: 'POST',
      body,
    });
    return response.text();
  };
  assert.match(await send('hello'), /Done/);
  assert.deepEqual(
    payloads[0].messages.map((m) => m.content),
    [SYSTEM_PROMPT, 'recent', 'reply', 'hello'],
  );
  assert.match(await send('[Diagram: map the process]', 'start' + 'Z'.repeat(300000) + 'end'), /Done/);
  const { input } = modelBudget('kimi-k3');
  const { messages, max_tokens } = payloads[1];
  assert.equal(max_tokens, replyTokens(modelBudget('kimi-k3'), messages));
  assert.ok(messages.reduce((n, m) => n + estimateTokens(m.content) + 12, 0) <= input);
  assert.match(messages[0].content, /mermaid/);
  assert.match(messages.at(-1).content, /^\[Diagram: map the process\].*start.*omitted.*end/s);
  assert.match(await send('[3D: build a car]'), /Done/);
  assert.match(payloads[2].messages[0].content, /importmap/);
  assert.equal(payloads[2].messages.at(-1).content, '[3D: build a car]');
  assert.match(await send('X'.repeat(250000)), /context limit/);
  assert.equal(payloads.length, 3);
  const retry = await send('offline test');
  assert.match(retry, /nemotron-super/);
  assert.match(retry, /Done/);
  assert.equal(payloads.length, 4);
});
