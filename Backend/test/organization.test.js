import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import Chat from '../models/Chat.js';
import User from '../models/User.js';
import { Project } from '../models/workspace.js';
import { signSession } from '../middleware/auth.js';
import chat from '../routes/chat.js';

test('organization actions require ownership and project access and never overwrite messages', async t => {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const owner = '1'.repeat(24), id = '2'.repeat(24), projectId = '3'.repeat(24);
  const app = express();
  app.use(express.json(), chat);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const writes = [];
  t.mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => ({}) }) }));
  t.mock.method(Project, 'findOne', filter => ({
    lean: async () => filter._id === projectId && filter.$or.some(rule => rule.members === owner) ? {} : null,
  }));
  t.mock.method(Chat, 'findOneAndUpdate', (filter, update) => ({
    select: () => ({ lean: async () => {
      if (filter._id !== id || filter.userId !== owner) return null;
      writes.push(update);
      return { _id: id, ...update.$set };
    } }),
  }));
  const edit = (body, user = owner) => fetch('http://127.0.0.1:' + server.address().port + '/' + id + '/organization', {
    method: 'PUT', headers: { Authorization: 'Bearer ' + signSession(user), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await edit({ pinned: true }, '4'.repeat(24))).status, 404);
  assert.equal((await edit({ projectId: '5'.repeat(24) })).status, 404);
  for (const body of [{}, { pinned: 'yes' }, { pinned: false, projectId }, { projectId: {} }]) {
    assert.equal((await edit(body)).status, 400);
  }
  assert.equal(writes.length, 0);
  for (const body of [{ pinned: true }, { pinned: false }, { projectId }, { projectId: null }]) {
    const response = await edit(body);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, { _id: id, projectId: body.projectId ?? null, pinned: !!body.pinned });
  }
  assert.deepEqual(writes, [
    { $set: { pinned: true } }, { $unset: { pinned: 1 } },
    { $set: { projectId } }, { $set: { projectId: null } },
  ]);
});
