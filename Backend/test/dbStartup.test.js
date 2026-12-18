import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectWithBackoff } from '../config/db.js';

test('initial database failure backs off, caps at 30 seconds and stops after success', async () => {
  let attempts = 0;
  const delays = [];
  await connectWithBackoff(
    async () => {
      if (++attempts < 8) throw Error('offline');
    },
    async (delay) => delays.push(delay),
    () => {},
  );
  assert.equal(attempts, 8);
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
});
