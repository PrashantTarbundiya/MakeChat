import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { generateFileBuffer } from '../utils/fileGenerator.js';
import FileDownload from '../models/FileDownload.js';
import User from '../models/User.js';
import { signSession } from '../middleware/auth.js';

const report = '# Review\n\n**Result** \\(x^2\\) and $y$.\n\n\\[\\frac{1}{2}\\]\n\n' +
  '| Name | Count |\n|---|---|\n| June | 192 |\n\n```js\nconst literal = "$x$";\n```';

test('Word exports contain editable equations, literal code and table data', async () => {
  const { buffer, mimetype } = await generateFileBuffer(report, 'docx');
  assert.match(mimetype, /wordprocessingml/);
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('word/document.xml').async('string');
  assert.equal(xml.match(/<m:oMath /g).length, 3);
  assert.match(xml, /<m:f>/);
  assert.match(xml, /<m:sSup>/);
  assert.doesNotMatch(xml, /MCEQ/);
  const { value } = await mammoth.extractRawText({ buffer });
  assert.match(value, /Review[\s\S]*June[\s\S]*192/);
  assert.match(value, /\$x\$/);
});

test('text files retain UTF-8, code fences inside the body and valid data', async () => {
  const payload = async (content, format) => (await generateFileBuffer(content, format)).buffer.toString();
  assert.equal(await payload('```csv\ncity,count\n東京,2\n```', 'csv'), 'city,count\n東京,2');
  assert.equal(await payload('```js\nconst t = "```";\n```', 'js'), 'const t = "```";');
  assert.equal(await payload(report, 'md'), report);
  assert.deepEqual(JSON.parse(await payload('```json\n{"x":2}\n```', 'json')), { x: 2 });
  await assert.rejects(payload('{"unfinished"', 'json'));
});

test('file chat saves real bytes, serves old records and can re-export an expired answer', async t => {
  for (const key of ['NVIDIA_API_KEY','GROQ_API_KEY','GEMINI_API','OPENROUTER_API_KEY','BYTEZ_API','JWT_SECRET'])
    process.env[key] = 'test-only';
  const { default: ai } = await import('../routes/ai.js');
  const { default: upload } = await import('../routes/upload.js');
  const app = express();
  app.use(express.json(), ai);
  app.use('/api/upload', upload);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const http = globalThis.fetch;
  let saved;
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => ({}) }) }));
  t.mock.method(FileDownload, 'create', async data => (saved = new FileDownload(data)));
  t.mock.method(FileDownload, 'findById', async () => saved);
  t.mock.method(globalThis, 'fetch', async () => new Response(
    'data: ' + JSON.stringify({ choices: [{ delta: { content: report } }] }) + '\n\ndata: [DONE]\n\n'));
  const body = new FormData();
  body.append('message', 'Save my review as a doxc');
  body.append('model', 'kimi-k3');
  const events = await (await http(base + '/chat', { method: 'POST', body })).text();
  const values = events.split('\n').filter(line => line.startsWith('data: {')).map(line => JSON.parse(line.slice(6)));
  const answer = values.map(row => row.content || '').join('');
  assert.ok(values.some(row => row.progress?.stage === 'exporting'));
  assert.doesNotMatch(answer, /FILE_GENERATING/);
  const file = JSON.parse(answer.match(/\[FILE_DOWNLOAD:(\{.+\})\]/)[1]);
  assert.equal(file.filename, 'review.docx');
  const res = await http(base + file.url);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /review.docx/);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), Buffer.from(saved.binary));
  saved = { filename: 'old.txt', mimetype: 'text/plain', data: 'YWJj', size: 3 };
  assert.equal(await (await http(base + file.url)).text(), 'abc');
  saved = null;
  assert.equal((await http(base + file.url)).status, 404);
  const rebuild = await http(base + '/api/upload/export', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + signSession('1'.repeat(24)) },
    body: JSON.stringify({ content: report, format: 'docx' }),
  });
  assert.equal(rebuild.status, 200);
  assert.ok((await JSZip.loadAsync(await rebuild.arrayBuffer())).file('word/document.xml'));
});
