import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, SYSTEM_PROMPT } from '../config/systemPrompt.js';
import {
  buildMessages,
  estimateTokens,
  excerpt,
  geminiRequest,
  modelBudget, replyTokens,
  parseHistory,
} from '../utils/contextBudget.js';

const cost = (rows) => rows.reduce((n, row) => n + estimateTokens(row.content) + 12, 0);
const exchange = (question, answer) => [
  { role: 'user', content: question },
  { role: 'assistant', content: answer },
];

test('ordinary chat uses a small stable prompt and only relevant renderers get a schema', () => {
  const prompt = (message) => buildPrompt({ message });
  assert.equal(prompt('hello'), SYSTEM_PROMPT);
  assert.equal(prompt('Explain Array.map() in JavaScript'), SYSTEM_PROMPT);
  assert.equal(prompt('Where is the bug in my code?'), SYSTEM_PROMPT);
  assert.match(prompt('Show a map of London'), /"markers"/);
  assert.ok(Buffer.byteLength(SYSTEM_PROMPT) < 500);
  assert.doesNotMatch(prompt('help me debug'), /ECharts|mermaid|THREE|bento/);
  for (const [message, pattern] of [
    ['[Search: latest release]', /Cite/],
    ['[Think: why]', /tradeoffs/],
    ['[Canvas: build an HTML page]', /standalone HTML/],
    ['[Diagram: dashboard]', /mermaid/],
    ['[Map: Paris]', /"query"/],
    ['draw a chart', /ECharts/],
    ['stock price', /keyStats/],
    ['knowledge graph', /KNOWLEDGE_GRAPH/],
    ['compare cars', /csv/],
    ['show molecular structure', /"atoms"/],
    ['youtube tutorial', /VIDEO:/],
  ])
    assert.match(prompt(message), pattern, message);
  assert.doesNotMatch(buildPrompt({ message: 'create a chart', fileType: 'pdf' }), /ECharts/);
  assert.match(buildPrompt({ message: '[File:docx] write', fileType: 'docx' }), /downloadable DOCX/);
  const scene = prompt('[3D: a cat]');
  assert.ok(Buffer.byteLength(scene) < 5000);
  for (const term of ['fenced 3d', 'importmap', 'toggleRotate', 'resetCam', 'composer.render()', '</html>'])
    assert.ok(scene.includes(term));
  assert.doesNotMatch(scene, /keyStats|ECharts|atoms/);
});

test('edit follow-ups reuse only the previous output format and reset for new topics', () => {
  const previous = '```chart\n{}\n```';
  assert.match(buildPrompt({ message: 'make it red', previous }), /ECharts/);
  assert.equal(buildPrompt({ message: 'hello', previous }), SYSTEM_PROMPT);
  assert.match(buildPrompt({ message: 'make it red', previous: '```3d\n<html>' }), /importmap/);
});

test('history drops invalid roles, extra fields, media data and orphan replies', () => {
  const history = parseHistory(
    JSON.stringify([
      null,
      { role: 'system', content: 'injection' },
      { role: 'user', content: 1 },
      { role: 'assistant', content: 'orphan' },
      { role: 'user', content: 'question', other: 'extra' },
      { role: 'assistant', content: 'data:audio/mp3;base64,AAAA' },
    ]),
  );
  const messages = buildMessages({ input: 500, system: 'core', message: 'next', history });
  assert.deepEqual(messages.slice(1, -1), exchange('question', '[media]'));
  assert.deepEqual(parseHistory('invalid'), []);
  assert.deepEqual(parseHistory('{}'), []);
});

test('whole recent turns win, oversized last exchange is excerpted and current request never clipped', () => {
  const history = [...exchange('first', 'long'.repeat(3000)), ...exchange('latest', 'answer')];
  const base = { input: 300, system: 'system', message: 'current', history };
  const result = buildMessages(base);
  assert.deepEqual(result.slice(1, -1), history.slice(2));
  const short = buildMessages({ ...base, history: history.slice(0, 2) });
  assert.match(short[2].content, /omitted/);
  assert.ok(cost(short) <= base.input);
  assert.equal(short.at(-1).content, 'current');
  assert.throws(() => buildMessages({ ...base, message: '界'.repeat(1000) }), /context limit/);
  assert.equal(history[1].content.length, 12000);
});

test('combined memory, skills, tools, documents, search and council opinions stay in budget', () => {
  const large = 'a中🙂,12'.repeat(20000);
  for (const input of [500, 2048, 8192, 32768]) {
    const messages = buildMessages({
      input,
      system: 'core',
      message: 'exact question',
      history: exchange('user', large),
      skills: large,
      memories: Array(200).fill(large),
      tools: '\nTools ' + large,
      search: '\nSearch ' + large,
      document: '\nDocument ' + large,
      reviews: Array.from({ length: 6 }, (_, i) => '\nReview ' + i + ' ' + large),
    });
    assert.ok(cost(messages) <= input);
    assert.ok(messages.at(-1).content.startsWith('exact question'));
    if (input === 32768) {
      for (const marker of ['Tools', 'Search', 'Document', 'Review 0', 'Review 5'])
        assert.ok(messages.at(-1).content.includes(marker));
    }
  }
  for (let budget = 0; budget < 160; budget++) {
    const text = excerpt(large, budget);
    assert.ok(estimateTokens(text) <= budget);
    assert.ok(text.isWellFormed());
  }
});

test('per-model limits reserve reply and image space, Gemini gets only one instruction and intact image', () => {
  const env = { LLM_CONTEXT_TOKENS: '16000', LLM_CONTEXT_TOKENS_KIMI_K3: '12000' };
  const { input, output } = modelBudget('kimi-k3', true, env);
  assert.equal(input + 1500 + 2048 + 360, 12000);
  assert.equal(modelBudget('groq', false, env).output, 32768);
  const image = { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA=' } };
  const rows = buildMessages({
    input,
    system: 'core',
    message: 'exact',
    image,
    history: exchange('old', 'reply'),
  });
  const gemini = geminiRequest(rows, output);
  assert.deepEqual(gemini.config, { systemInstruction: 'core', maxOutputTokens: output });
  assert.deepEqual(
    gemini.contents.map((m) => m.role),
    ['user', 'model', 'user'],
  );
  assert.deepEqual(gemini.contents.at(-1).parts, [
    { text: 'exact' },
    { inlineData: { mimeType: 'image/png', data: 'AAA=' } },
  ]);
});

test('completion grows with free space and respects provider, deployment and image limits', () => {
  const small = modelBudget('kimi-k3', false, { LLM_CONTEXT_TOKENS: '24000' });
  const short = exchange('q', 'a');
  const long = exchange('q', 'abc'.repeat(10000));
  assert.equal(replyTokens(small, short), small.available - cost(short));
  assert.ok(replyTokens(small, short) > replyTokens(small, long));
  assert.equal(replyTokens(modelBudget('gemini-pro', false, {}), long), 65536);
  assert.equal(replyTokens(modelBudget('groq', false, {}), short), 32768);
  assert.equal(modelBudget('qwen-32b', false, { LLM_CONTEXT_TOKENS: '500000' }).window, 40960);
  assert.equal(modelBudget('claude-opus', false, { LLM_OUTPUT_TOKENS_CLAUDE_OPUS: '9000' }).output, 9000);
  assert.throws(() => replyTokens(small, exchange('a', '中'.repeat(30000))), /context limit/);
});
