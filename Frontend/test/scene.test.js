import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sceneDocument } from '../src/utils/scene.js';
import { createGeneration, finishReply, promptFor } from '../src/utils/generation.js';

test('3D mode remains explicit even if a search keyword occurs', () => {
  assert.equal(promptFor('[3D: latest design]').message, '[3D: latest design]');
});
test('a closed import map is insufficient and truncated scripts never run', () => {
  const head = '<html><script type="importmap">{}</script>';
  assert.equal(sceneDocument(head), null);
  assert.equal(sceneDocument(head + '<script>const scene = '), null);
  assert.match(sceneDocument(head + '<script>start()</script>'), /start\(\)/);
});
test('approval is visible even when there is no answer text', () => {
  const job = createGeneration('gpt-oss', 'normal', []);
  job.transition('streaming');
  job.push({ toolApprovalRequired: { approvalId: 'id', toolName: 'send' } });
  const reply = finishReply(job, 'completed');
  assert.equal(reply.toolCalls[0].status, 'pending');
  assert.ok(reply.content);
});
