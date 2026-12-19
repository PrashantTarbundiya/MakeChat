import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultWidth, minWidth, maxWidth, sidebarWidth, groupChats } from '../src/utils/sidebar.js';

test('sidebar restores only sensible widths and clamps keyboard and pointer input', () => {
  for (const input of [null, 'broken', Infinity, '']) assert.equal(sidebarWidth(input), defaultWidth);
  assert.equal(sidebarWidth(-45), minWidth);
  assert.equal(sidebarWidth('337.7'), 338);
  assert.equal(sidebarWidth(1200), maxWidth);
});

test('pinned chats appear once above the current local calendar day', () => {
  const now = new Date(2026, 2, 1, 0, 5);
  const today = { updatedAt: now };
  const yesterday = { createdAt: new Date(2026, 1, 28, 23, 58) };
  const pin = { pinned: true, updatedAt: new Date(2025, 1) };
  assert.deepEqual(groupChats([today, yesterday, pin], now), [
    ['Pinned', [pin]], ['Today', [today]], ['Yesterday', [yesterday]],
  ]);
  assert.deepEqual(groupChats([], now), []);
});
