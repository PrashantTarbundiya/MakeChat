import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCall, PlannerError } from '../services/planner.js';
import { extensionFailure } from '../services/extensionFailure.js';
import { request } from '../utils/ssrfGuard.js';

test('only planning gets the longer deadline, client cancellation still wins', async t => {
  process.env.OPENROUTER_API_KEY = 'test';
  const timeouts = [];
  const original = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', ms => {
    timeouts.push(ms);
    return original(ms);
  });
  const controller = new AbortController();
  const input = {
    model: 'nemotron-super', modelId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    prompt: 'Search Gmail', tools: [{ name: 't0_search_gmail', description: 'search mail', inputSchema: { type: 'object' } }],
    results: [], signal: controller.signal,
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    options.signal.throwIfAborted();
    return Response.json({ choices: [{ message: { content: 'No action' } }] });
  });
  await planCall(input);
  await request('https://example.com/');
  assert.deepEqual(timeouts, [90000, 15000]);
  controller.abort();
  await assert.rejects(planCall(input), { name: 'AbortError' });
});

test('a previous action suppresses retry, provider details stay private and vault failures are distinct', () => {
  const later = extensionFailure(new PlannerError('timeout'), 'nemotron-super', true);
  assert.equal(later.retryConnector, false);
  assert.match(later.content, /Activity/);
  assert.doesNotMatch(later.content, /No connector action ran/);
  assert.match(extensionFailure(new Error('Approval vault unavailable')).content, /CONNECTOR_ENCRYPTION_KEY/);
  assert.doesNotMatch(extensionFailure(new Error('private details')).content, /private details|vault/);
});
