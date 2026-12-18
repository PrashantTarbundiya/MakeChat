import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMath, equationBody } from '../src/utils/answerMath.js';
import { answerText, fileBlob, exportReply } from '../src/utils/replyFiles.js';

test('mixed inline math, display equations, prices and code remain independent', () => {
  const code = '```js\nconst x = "\\\\[foo\\\\]";\n```';
  const input = 'Costs $5 and $20. \\(x^2\\) and `\\(literal\\)`\n' + code + '\n\\[a+b\\]';
  const out = normalizeMath(input);
  assert.ok(out.includes(code));
  assert.ok(out.includes('`\\(literal\\)`'));
  assert.ok(out.includes('\\$5 and \\$20.'));
  assert.ok(out.includes('$x^2$'));
  assert.ok(out.includes('$$\na+b\n$$'));
  assert.equal(equationBody('$$x+2$$'), 'x+2');
  assert.ok(normalizeMath('$$x=2$$').includes('$$\nx=2\n$$'));
  assert.equal(normalizeMath('\\[unfinished'), '\\[unfinished');
});

test('download keeps raw Unicode and excludes internal metadata', async () => {
  const text = 'a b, 100% + π';
  const raw = text + '\n[FILE_GENERATING]\n[FILE_DOWNLOAD:{"filename":"data.csv","url":"/file"}]';
  assert.equal(answerText(raw), text);
  assert.equal(await (await exportReply(raw, 'md')).text(), text);
  assert.equal(await (await fileBlob({ filename: 'data.csv', content: text })).text(), text);
  await assert.rejects(fileBlob({ filename: 'invalid.docx', content: 'YWJj' }), /invalid/);
});

test('expired document is rebuilt from the saved answer without sending it to an old host', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push([url, options]);
    return options ? new Response('%PDF-test') : new Response('', { status: 404 });
  });
  const storage = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'test' }, configurable: true });
  t.after(() => Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true }));
  const url = 'http://localhost:8000/api/upload/download/' + 'a'.repeat(24);
  const blob = await fileBlob({ filename: 'report.pdf', source: 'Saved reply', url });
  assert.equal(await blob.text(), '%PDF-test');
  assert.equal(requests[0][0], '/api/upload/download/' + 'a'.repeat(24));
  assert.equal(requests[1][0], '/api/upload/export');
  assert.equal(JSON.parse(requests[1][1].body).content, 'Saved reply');
});
