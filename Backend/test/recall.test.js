import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retrieve, summarize } from '../services/recall.js';
import { buildMessages, estimateTokens } from '../utils/contextBudget.js';
test('local recall matches concepts, excludes unrelated details and extracts prior decisions', () => {
  assert.deepEqual(retrieve('What is my occupation?', ['I work as an architect', 'Blue bicycle']), [
    'I work as an architect',
  ]);
  assert.equal(retrieve('football', ['I work as an architect']).length, 0);
  assert.match(summarize([{ content: 'We decided to use zinc. Other text.' }], 'palette'), /zinc/);
  const history = Array.from({ length: 40 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'We decided to use zinc. ' + 'sample '.repeat(90),
  }));
  const rows = buildMessages({ input: 2300, system: 'core', message: 'palette?', history });
  assert.match(rows.at(-1).content, /zinc/);
  assert.ok(rows.reduce((s, m) => s + estimateTokens(m.content) + 12, 0) <= 2300);
});
