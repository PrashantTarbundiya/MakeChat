import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import extensions from '../routes/extensions.js';
import User from '../models/User.js';
import { Skill } from '../models/extensions.js';
import { parseSkill } from '../services/skillResolver.js';

test('skill import accepts Markdown, preserves variables and rejects malformed metadata', () => {
  const draft = parseSkill('# Quick Notes!\nWrite in a {{tone}} tone.');
  assert.equal(draft.slug, 'quick-notes');
  assert.deepEqual(draft.variables, [{ key: 'tone', defaultValue: '' }]);
  assert.throws(() => parseSkill('---\nname: bad\nwrite'), /Close the YAML/);
  assert.throws(() => parseSkill('---\nname: [\n---\nwrite'), /Invalid SKILL/);
  assert.throws(() => parseSkill('  '), /Paste instructions/);
});

test('authenticated skill routes handle editor, preview, import, and validation', async t => {
  const userId = '1'.repeat(24);
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => ({ _id: userId }) }) }));
  const saved = [];
  t.mock.method(Skill.prototype, 'save', async function () {
    await this.validate();
    if (saved.includes(this.slug)) throw Object.assign(new Error('duplicate'), { code: 11000 });
    saved.push(this.slug);
  });
  const app = express();
  app.use(express.json(), extensions);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const send = async (path, data, status = 200) => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/skills' + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + jwt.sign({ userId }, process.env.JWT_SECRET), 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result;
  };
  const draft = { name: 'Quick Notes!', slug: '', instructions: 'Write notes.' };
  assert.equal((await send('/preview', { skill: draft })).text, draft.instructions);
  assert.equal((await send('', draft)).slug, 'quick-notes');
  assert.match((await send('', draft, 400)).error, /already in use/);
  assert.equal((await send('', { ...draft, slug: '/My Notes' })).slug, 'my-notes');
  assert.match((await send('', { ...draft, slug: 'review' }, 400)).error, /built in/);
  assert.match((await send('', { ...draft, instructions: '' }, 400)).error, /instructions/);
  assert.equal((await send('/import', { text: '# Daily summary\nSummarize changes' })).slug, 'daily-summary');
  const imported = await send('/import', { text: '---\r\nname: My skill\r\nbindings: [x]\r\nenabledByDefault: true\r\n---\r\nDo work' });
  assert.deepEqual(imported.bindings, []);
  assert.equal(imported.enabledByDefault, false);
  assert.equal((await send('', imported)).slug, 'my-skill');
  assert.match((await send('/import', {}, 400)).error, /Paste instructions/);
  assert.deepEqual(saved, ['quick-notes', 'my-notes', 'my-skill']);
});
