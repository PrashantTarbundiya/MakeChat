import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeneration, createReply, finishReply, modelHistory, promptFor, readEvents, webSearchIssue } from '../src/utils/generation.js';
import { createSaveQueue } from '../src/utils/saveQueue.js';

function bytes(text) {
  const data = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (const value of data) controller.enqueue(Uint8Array.of(value));
      controller.close();
    }
  });
}

test('SSE survives split Unicode, CRLF, and a last line without a newline', async () => {
  const events = [];
  await readEvents(bytes(': comment\r\ndata: {"content":"📄"}\r\n\r\ndata:[DONE]'), e => events.push(e));
  assert.deepEqual(events, [{ content: '📄' }]);
  await assert.rejects(readEvents(bytes('data: {"content":"partial"}'), () => {}), /interrupted/);
  await assert.rejects(readEvents(bytes('data: broken\n'), () => {}), SyntaxError);
});

test('reasoning, partial tags, unclosed blocks, and literal angle brackets', () => {
  const reply = createReply('normal');
  reply.push({ reasoning: 'first' });
  for (const content of 'hello<think> two </think>!<1/4><think>three') reply.push({ content });
  assert.deepEqual(reply.snapshot(true), { content: 'hello!', thinking: 'first\n\ntwo\n\nthree' });
  const other = createReply('normal');
  other.push({ content: '1 <' });
  assert.equal(other.snapshot(true).content, '1 <');
});

test('audio replaces its loading placeholder', () => {
  const reply = createReply('flux-tts');
  reply.push({ content: 'loading' });
  reply.push({ content: '<div class="media-container">audio</div>' });
  assert.equal(reply.snapshot(true).content, '<div class="media-container">audio</div>');
});

test('independent streams, stop, version history and terminal guards', () => {
  const a = createGeneration('one', 'think', []);
  const b = createGeneration('two', 'normal', []);
  const old = { content: 'old', versions: ['old'] };
  for (const run of [a, b]) run.transition('streaming');
  a.push({ content: 'partial' });
  b.push({ content: 'second' });
  a.controller.abort();
  assert.deepEqual(finishReply(a, 'stopped', old).versions, ['old', 'partial [Stopped]']);
  assert.equal(b.controller.signal.aborted, false);
  b.resume();
  assert.equal(b.getSnapshot().content, 'second');
  assert.equal(finishReply(b, 'completed').content, 'second');
  assert.throws(() => b.transition('streaming'), /Invalid transition/);
  assert.deepEqual(old.versions, ['old']);
});

test('failed or empty regeneration restores the original', () => {
  const original = { content: 'first answer' };
  for (const status of ['failed', 'stopped', 'completed']) {
    const job = createGeneration('model', 'search', []);
    job.transition('streaming');
    assert.equal(finishReply(job, status, original), original);
  }
});

test('a burst of events is coalesced and the final snapshot is lossless', async () => {
  const job = createGeneration('model', 'normal', []);
  job.transition('streaming');
  let count = 0;
  job.subscribe(() => count++);
  for (let i = 0; i < 10000; i++) job.push({ content: 'x' });
  await new Promise(resolve => setTimeout(resolve, 65));
  assert.equal(count, 1);
  job.push({ content: '!' });
  assert.equal(finishReply(job, 'completed').content, 'x'.repeat(10000) + '!');
});

test('explicit modes win and the model receives only visible history', () => {
  assert.equal(promptFor('latest news').mode, 'search');
  assert.equal(promptFor('[Canvas: latest news]').mode, 'canvas');
  assert.equal(promptFor('why', 'search').message, '[Search: why]');
  const msg = { role: 'assistant', content: 'ok', versions: ['old'], thinking: 'notes' };
  assert.deepEqual(JSON.parse(modelHistory([msg])), [{ role: 'assistant', content: 'ok' }]);
});

test('writes are serialized per chat, coalesced and released even after failure', async () => {
  const calls = [];
  let release, failures = 0;
  const hold = new Promise(resolve => { release = resolve; });
  const queue = createSaveQueue(async (id, data) => {
    calls.push([id, data]);
    if (data === 1) await hold;
    if (data === 3) throw new Error('offline');
  }, () => {}, () => failures++);
  const done = queue.save('a', 1);
  queue.save('a', 2);
  queue.save('a', 3);
  await queue.save('b', 4);
  assert.equal(queue.get('a'), 3);
  release();
  await done;
  assert.deepEqual(calls, [['a', 1], ['b', 4], ['a', 3]]);
  assert.equal(failures, 1);
  assert.equal(queue.get('a'), undefined);
});

test('model history bounds transport without changing saved content or including the new question', () => {
  const messages = Array.from({ length: 400 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user', content: String(i), thinking: 'private'
  }));
  messages.push({ role: 'system', content: 'injected' }, { role: 'user', content: 'new question' });
  const recent = JSON.parse(modelHistory(messages, messages.length - 1));
  assert.equal(recent.length, 400);
  assert.deepEqual(recent.at(-1), { role: 'assistant', content: '399' });
  const huge = 'start' + '🙂'.repeat(1150000) + 'end';
  const long = [{ role: 'user', content: 'request' }, { role: 'assistant', content: huge }];
  const payload = modelHistory(long);
  assert.ok(new TextEncoder().encode(payload).length <= 4 * 1024 * 1024);
  assert.match(JSON.parse(payload)[1].content, /^start.*omitted.*end$/s);
  assert.equal(long[1].content, huge);
  assert.doesNotMatch(modelHistory([{ role: 'assistant', content: 'data:audio/mp3;base64,AAAA' }]), /AAAA/);
});

test('search intent matches whole words and leaves ordinary reasoning alone', () => {
  assert.equal(promptFor('why is it concurrent?').mode, 'think');
  assert.equal(promptFor('convert this newsletter to a table').mode, 'normal');
  assert.equal(promptFor('Search the web for solar costs').mode, 'search');
});

test('direct web search overrides inference, while ordinary sends retain their mode', () => {
  const query = 'why do leaves change color';
  assert.equal(promptFor(query).mode, 'think');
  assert.deepEqual(promptFor(query, undefined, true), {
    mode: 'search', content: query, message: '[Search: why do leaves change color]',
  });
  assert.equal(webSearchIssue('React useEffect documentation', 'nemotron-super'), undefined);
  assert.equal(webSearchIssue('https://example.org/path', 'nemotron-super'), undefined);
  assert.match(webSearchIssue('   ', 'nemotron-super'), /query/);
  assert.match(webSearchIssue('a map', 'bytez-image'), /text model/);
  assert.match(webSearchIssue('@Gmail my email', 'nemotron-super'), /apps/);
  assert.match(webSearchIssue('/review mail', 'nemotron-super'), /skills/);
});
