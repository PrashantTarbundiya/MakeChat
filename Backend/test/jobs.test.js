import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taskSchema, runSteps, readArticle } from '../services/jobs.js';
test('research gathers distinct sources, filters invalid links and reviews draft', async () => {
  const task = taskSchema.parse({
    prompt: 'question',
    steps: [{ kind: 'search' }, { kind: 'write' }, { kind: 'review' }],
  });
  const log = [];
  const result = await runSteps(task, (s) => log.push(s), new AbortController().signal, {
    search: async () => [
      { title: 'ref', snippet: 'evidence', url: 'https://example.com' },
      { url: 'javascript:no' },
    ],
    generate: async (_, system, request) => {
      assert.match(request, /evidence/);
      return request.includes('draft answer') ? 'reviewed' : 'draft answer';
    },
  });
  assert.equal(result.output, 'reviewed');
  assert.equal(result.sources.length, 1);
  assert.equal(log.length, 4);
});
test('job limits, cancellation, missing results and chained transformations', async () => {
  const prompt = 'hello';
  assert.throws(() => taskSchema.parse({ prompt, steps: Array(8).fill({ kind: 'write' }) }));
  const task = { prompt, steps: [{ kind: 'search' }] };
  await assert.rejects(
    runSteps(task, () => {}, AbortSignal.abort()),
    /abort/i,
  );
  await assert.rejects(
    runSteps(task, () => {}, new AbortController().signal, { search: async () => [] }),
    /No sources/,
  );
  const result = await runSteps(
    { prompt, steps: [{ kind: 'code', instruction: 'return input.prompt.length' }] },
    () => {},
    new AbortController().signal,
  );
  assert.equal(result.output, '5');
});

test('research extracts topic paragraphs while excluding scripts and navigation', async () => {
  const article = 'Solar panels generate electricity from the sunlight that reaches the array at midday.';
  const html = '<nav><p>Navigation text ' + article + '</p></nav><p>' + article + '</p><script>bad</script>';
  const get = async () => new Response(html, { headers: { 'content-type': 'text/html' } });
  assert.equal(await readArticle('https://example.test', 'solar', undefined, get), article);
  assert.equal(await readArticle('http://example.test', 'solar', undefined, get), '');
});

test('long drafts survive workflow review and the final save', async () => {
  const draft = 'abc'.repeat(30000) + ' final paragraph';
  const job = taskSchema.parse({ prompt: 'Review', steps: [{kind:'write'}, {kind:'review'}] });
  let count = 0;
  const result = await runSteps(job, () => {}, new AbortController().signal, {
    generate: async (_, system, request) => {
      if (count++) assert.ok(request.includes(draft));
      return draft;
    },
  });
  assert.equal(result.output, draft);
});
