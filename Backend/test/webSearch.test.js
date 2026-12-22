import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Chat from '../models/Chat.js';
import UsageStats from '../models/UsageStats.js';
import UserMemory from '../models/UserMemory.js';
import { needsLiveSearch, performWebSearch, searchQuery, unavailable } from '../utils/webSearch.js';
import { runSteps, taskFailure, taskSchema } from '../services/jobs.js';

const result = url => `<div class="result"><a class="result__a" href="${url}">Solar costs</a>
  <div class="result__snippet">Report on <b>solar</b> production</div></div>`;
const html = result('//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2Freport%23section')
  + result('https://example.org/report') + result('javascript:alert(1)') + result('https://owner@example.org');
const feed = '<rss><channel><item><title>Daily update</title><link>https://news.example.org/post</link>' +
  '<pubDate>Tue, 12 May 2026 10:00:00 GMT</pubDate></item></channel></rss>';

test('search isolates provider errors, strips tags and deduplicates safe destination links', async () => {
  const calls = [];
  const rows = await performWebSearch('[Search: Search the web for solar costs]', undefined, {
    key: 'fixture',
    get: async (url, options) => {
      calls.push(url);
      assert.equal(options.params.q, 'solar costs');
      if (url.includes('brave')) throw Error('rate limited');
      assert.equal(options.headers?.['X-Subscription-Token'], undefined);
      return html;
    },
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(rows, [{ title: 'Solar costs', snippet: 'Report on solar production',
    url: 'https://example.org/report', source: 'DuckDuckGo' }]);
  assert.equal(searchQuery('[Think: latest weather]'), 'latest weather');
  assert.equal(needsLiveSearch('why is this concurrent algorithm slow?'), false);
  assert.equal(needsLiveSearch('weather today'), true);
});

test('a blocked result page falls back to news and cancellation never triggers another request', async () => {
  const rows = await performWebSearch('solar news', undefined, {
    key: '', get: async (url, { params }) => {
      if (url.includes('duckduckgo')) return '<form>Unavailable</form>';
      assert.equal(new URL(url).hostname, 'news.google.com');
      // Bare 'en' redirects. Production requests deliberately disallow redirects.
      assert.deepEqual(params, { q: 'solar news', hl: 'en-US', gl: 'US', ceid: 'US:en' });
      return feed;
    },
  });
  assert.equal(rows[0].source, 'Google News');
  assert.match(rows[0].snippet, /Headline only.*12 May/);
  const controller = new AbortController();
  let calls = 0;
  await assert.rejects(performWebSearch('solar', controller.signal, {
    key: '', get: async () => { calls++; controller.abort(); throw Error('stop'); },
  }), { name: 'AbortError' });
  assert.equal(calls, 1);
  await assert.rejects(performWebSearch('solar', undefined, {
    key: '', get: async () => { throw Error('private details'); },
  }), { message: unavailable });
});

test('ordinary web queries fall back to general results and keep a bounded list of clean links', async () => {
  const hosts = [];
  const rows = await performWebSearch('[Search: React useEffect documentation]', undefined, {
    key: '', limit: 1,
    get: async (url, options) => {
      hosts.push(new URL(url).hostname);
      if (url.includes('duckduckgo')) throw Error('Timed out');
      assert.deepEqual(options.params, { q: 'React useEffect documentation', format: 'rss' });
      return '<rss><channel><item><title>Invalid</title><link>javascript:alert(0)</link><description>Skip</description></item>' +
        '<item><title>useEffect</title><link>https://example.org/docs</link><description><![CDATA[<b>React</b> docs]]></description></item>' +
        '<item><title>More</title><link>https://example.org/more</link><description>More docs</description></item></channel></rss>';
    },
  });
  assert.deepEqual(hosts, ['html.duckduckgo.com', 'www.bing.com']);
  assert.deepEqual(rows, [{ title: 'useEffect', snippet: 'React docs', url: 'https://example.org/docs', source: 'Bing' }]);
});

test('one query per workflow step, with usable links retained before draft failure', async () => {
  const job = taskSchema.parse({ prompt: 'solar costs', steps: [
    { kind: 'search' }, { kind: 'write', model: 'lightning' },
  ] });
  const queries = [];
  let checkpoint;
  await assert.rejects(runSteps(job, (_, step, links) => {
    if (links) checkpoint = links;
  }, new AbortController().signal, {
    search: async q => { queries.push(q); return [{ url: 'https://example.org/report', title: 'Solar', snippet: 'Report' }]; },
    read: async () => { throw Error('unreachable'); },
    generate: async (model, _, prompt) => {
      assert.equal(model, 'lightning');
      assert.match(prompt, /Snippet Solar Report/);
      throw Error('Model busy');
    },
  }), /Model busy/);
  assert.deepEqual(queries, ['solar costs']);
  assert.deepEqual(checkpoint, [{ title: 'Solar', url: 'https://example.org/report', read: false }]);
  assert.match(taskFailure(Error('Model busy'), job.steps[1]), /Draft.*Lightning.*rate-limited/);
  assert.match(taskFailure(Error('Model missing'), { kind: 'review', model: 'deepseek' }), /Review.*DeepSeek/);
  assert.equal(taskFailure(Error('blocked'), job.steps[0]), unavailable);
});

function configureSearchFixture() {
  for (const key of ['NVIDIA_API_KEY','GROQ_API_KEY','GEMINI_API','OPENROUTER_API_KEY','BYTEZ_API','JWT_SECRET'])
    process.env[key] = 'test-only';
  delete process.env.BRAVE_SEARCH_API_KEY;
}

test('chat routes skip routine reasoning, use live sources, and keep links when generation fails', async t => {
  configureSearchFixture();
  const { default: ai } = await import('../routes/ai.js');
  const app = express();
  app.use(express.json(), ai);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const http = globalThis.fetch;
  let searches = 0, blocked = false, failed = false;
  const models = [];
  t.mock.method(axios, 'get', async () => {
    searches++;
    if (blocked) throw Error('provider failed');
    return { status: 200, data: html };
  });
  t.mock.method(globalThis, 'fetch', async (_, opts) => {
    models.push(JSON.parse(opts.body).messages);
    if (failed) throw Error('Provider unavailable');
    return new Response('data: {"choices":[{"delta":{"content":"done"}}]}\n\ndata: [DONE]\n\n');
  });
  const send = async (message, fallback = '0') => {
    const response = await http('http://127.0.0.1:' + server.address().port + '/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, model: 'kimi-k3', fallback }),
    });
    const text = await response.text();
    assert.match(text, /data: \[DONE\]/);
    return text;
  };
  assert.match(await send('[Think: Why does this loop repeat?]'), /done/);
  assert.equal(searches, 0);
  const reply = await send('Latest solar news');
  assert.match(reply, /searching/);
  assert.match(reply, /done[\s\S]*Web search results.*example.org/);
  assert.equal(searches, 1);
  assert.match(JSON.stringify(models.at(-1)), /example.org\/report/);
  failed = true;
  assert.match(await send('[Search: solar costs]'), /Web search results.*example.org/);
  // A network failure on the optional second model must also retain the search.
  assert.match(await send('[Search: solar costs]', '1'), /Web search results.*example.org/);
  assert.equal(searches, 3);
  blocked = true;
  assert.match(await send('[Search: solar costs]'), /temporarily unavailable/);
  assert.equal(models.length, 5);
});

test('direct multipart search bypasses pinned apps and tries headlines last without a keyword', async t => {
  configureSearchFixture();
  const { default: ai } = await import('../routes/ai.js');
  const userId = '1'.repeat(24), chatId = '2'.repeat(24);
  const fake = value => ({ select: () => ({ lean: async () => value }) });
  t.mock.method(User, 'findById', id => fake(id === userId ? { _id: id } : null));
  const chats = t.mock.method(Chat, 'findOne', q => fake(q.userId === userId && q._id === chatId
    ? { toolsEnabled: true, enabledConnectorIds: ['3'.repeat(24)] } : null));
  t.mock.method(UserMemory, 'findOne', async () => null);
  t.mock.method(UsageStats, 'trackUsage', async () => {});
  const app = express();
  app.use(ai);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const http = globalThis.fetch;
  const attempts = [], prompts = [];
  t.mock.method(axios, 'get', async (url, { params }) => {
    attempts.push([new URL(url).hostname, params.q]);
    if (url.includes('duckduckgo')) throw Error('blocked');
    return { status: 200, data: url.includes('bing.com') ? '<rss><channel/></rss>' : feed };
  });
  t.mock.method(globalThis, 'fetch', async (_, opts) => {
    prompts.push(JSON.parse(opts.body).messages);
    return new Response('data: {"choices":[{"delta":{"content":"done"}}]}\n\ndata: [DONE]\n\n');
  });
  async function send(message, options = {}) {
    const body = new FormData();
    const fields = { message, chatId, model: 'kimi-k3', history: '[]', webSearch: '1', ...options };
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    const response = await http('http://127.0.0.1:' + server.address().port + '/chat', {
      method: 'POST', body, headers: { authorization: 'Bearer ' + jwt.sign({ userId }, process.env.JWT_SECRET) },
    });
    const text = await response.text();
    assert.match(text, /data: \[DONE\]/);
    return text;
  }
  const query = 'solar costs';
  const reply = await send(query);
  assert.match(reply, /searching[\s\S]*done[\s\S]*news.example.org/);
  assert.equal(chats.mock.callCount(), 1, 'checks ownership without loading connector settings');
  assert.deepEqual(attempts, [
    ['html.duckduckgo.com', query], ['www.bing.com', query], ['news.google.com', query],
  ]);
  assert.match(JSON.stringify(prompts[0]), /Headline only/);
  assert.match(await send('[Search: @Gmail my messages]'), /Turn off Web search/);
  assert.match(await send('solar', { model: 'bytez-image' }), /text model/);
  assert.match(await send('[Search: ]'), /query/);
  assert.equal(attempts.length, 3);
  assert.equal(prompts.length, 1);
});
