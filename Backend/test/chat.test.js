import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { historyOrder, historyPage, historyResult } from '../utils/chatHistory.js';
import { relayCompletion } from '../utils/providerStream.js';

test('cursor uses the last included ID as a tie breaker, preserving the user filter', () => {
  const updatedAt = new Date(1700000000000);
  const rows = [3, 2, 1].map(i => ({ _id: String(i).padStart(24, '0'), updatedAt }));
  const { items, nextCursor } = historyResult(rows, 2);
  assert.deepEqual(items, rows.slice(0, 2));
  const { filter, size } = historyPage('owner', { cursor: nextCursor, limit: '999' });
  assert.equal(size, 100);
  assert.equal(filter.userId, 'owner');
  assert.deepEqual(filter.$or, [
    { updatedAt: { $lt: updatedAt } },
    { updatedAt, _id: { $lt: rows[1]._id } }
  ]);
  assert.equal(historyResult([], 40).nextCursor, null);
  assert.equal(historyResult(rows, 3).nextCursor, null);
});

test('rejects malformed pagination and escapes literal search terms', () => {
  for (const query of [{ limit: '0' }, { limit: '-1' }, { cursor: 'broken' }, { q: {} }, { q: 'a'.repeat(257) }]) {
    assert.equal(historyPage('owner', query), null);
  }
  const { filter } = historyPage('owner', { q: 'a.*[1]$' });
  const regex = new RegExp(filter.title.$regex, filter.title.$options);
  assert.ok(regex.test('A.*[1]$'));
  assert.ok(!regex.test('abc1'));
});

test('provider relay handles fragmented UTF-8, honors backpressure, and emits deltas only', async () => {
  const events = ['one', '🌏', 'three'].map(content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\r\n\r\n`);
  const body = new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(events.join('') + 'data: [DONE]\n')) {
        controller.enqueue(Uint8Array.of(byte));
      }
      controller.close();
    }
  });
  const res = new EventEmitter();
  const output = [];
  res.write = line => {
    output.push(JSON.parse(line.slice(5)).content);
    queueMicrotask(() => res.emit('drain'));
    return false;
  };
  assert.equal(await relayCompletion(body, res, new AbortController().signal), 'one🌏three');
  assert.deepEqual(output, ['one', '🌏', 'three']);
});

test('pinned history transitions into regular chats without losing newer unpinned rows', () => {
  assert.deepEqual(historyOrder, { pinned: -1, updatedAt: -1, _id: -1 });
  const pinned = { _id: 'a'.repeat(24), updatedAt: new Date(100), pinned: true };
  const regular = { _id: 'b'.repeat(24), updatedAt: new Date(200) };
  const cursor = historyResult([pinned, regular], 1).nextCursor;
  const { filter } = historyPage('owner', { cursor, q: 'plan' });
  assert.equal(filter.userId, 'owner');
  assert.equal(filter.title.$regex, 'plan');
  assert.deepEqual(filter.$or, [
    { pinned: true, $or: [{ updatedAt: { $lt: pinned.updatedAt } },
      { updatedAt: pinned.updatedAt, _id: { $lt: pinned._id } }] },
    { pinned: null },
  ]);
  const next = historyResult([regular, {}], 1).nextCursor;
  assert.equal(historyPage('owner', { cursor: next }).filter.pinned, null);
  assert.equal(historyPage('owner', { cursor: 'p:' + cursor }), null);
});
