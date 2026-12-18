import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parseDashboard } from '../src/utils/dashboard.js';

test('dashboard reads one complete object even with quoted braces and a trailing explanation', () => {
  const text = 'Markets "rose" } today {';
  const input = JSON.stringify({
    news: [{ text }, null],
    keyStats: [{ label: 'Sales', value: 0, trend: 5 }, { label: {}, value: 10 }],
    sentiment: { score: 110, label: 'Positive' },
  });
  const result = parseDashboard('```json\n' + input + '\n```\nNotes: {more}');
  assert.equal(result.news[0].text, text);
  assert.deepEqual(result.keyStats, [{ label: 'Sales', value: '0', trend: '5' }]);
  assert.equal(result.sentiment.score, 100);
  assert.equal(parseDashboard(input.slice(0, -1)), null);
  assert.equal(parseDashboard('{"keyStats":{},"sentiment":null}'), null);
  assert.equal(parseDashboard('{broken}'), null);
});

test('Vercel serves the app on deep links and leaves missing chunks to the file server', () => {
  const { rewrites } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  const routes = rewrites.filter(rule => rule.destination === '/index.html')
    .map(rule => new RegExp('^' + rule.source.replace(/:\w+/g, '[^/]+') + '$'));
  for (const page of ['/chat', '/chat/123', '/share/demo', '/auth/google/callback', '/login', '/signup', '/forgot-password']) {
    assert.ok(routes.some(route => route.test(page)), page);
  }
  for (const file of ['/assets/Charts-old.js', '/assets/ChartEngine-old.js', '/assets/old.css']) {
    assert.ok(!routes.some(route => route.test(file)), file);
  }
});

test('the worker rejects HTML for chart modules and caches only the working asset', async () => {
  const origin = 'https://makechat.test';
  const handlers = {};
  const html = new Response('<html/>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  const js = new Response('export default 1', { headers: { 'content-type': 'application/javascript' } });
  Object.defineProperty(js, 'type', { value: 'basic' });
  let cached = html;
  let requests = 0;
  const cache = { match: async () => cached, put: async (_, response) => { cached = response; } };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    self: { location: { origin }, addEventListener: (type, handler) => { handlers[type] = handler; } },
    caches: { open: async () => cache },
    URL, Response,
    fetch: async () => ++requests === 1 ? html : js,
  });
  const getModule = async () => {
    const writes = [];
    let result;
    handlers.fetch({
      request: new Request(origin + '/assets/Charts-old.js'),
      respondWith(promise) { result = promise; },
      waitUntil(promise) { writes.push(promise); },
    });
    const response = await result;
    await Promise.all(writes);
    return response;
  };
  assert.equal((await getModule()).status, 404);
  assert.equal(cached, html);
  assert.equal(await (await getModule()).text(), 'export default 1');
  assert.equal(await (await getModule()).text(), 'export default 1');
  assert.equal(requests, 2);
});
