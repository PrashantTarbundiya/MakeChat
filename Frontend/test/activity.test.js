import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReadiness } from '../src/utils/readiness.js';
import { replyActivity, livePresentation } from '../src/utils/generationProgress.js';
import { createGeneration, finishReply } from '../src/utils/generation.js';

test('history, extensions and save share one readiness check and cancellation is isolated', async () => {
  let probes = 0;
  const gate = createReadiness(
    async () => {
      probes++;
      if (probes === 1) throw Error('ECONNREFUSED');
      return { dbConnected: probes === 3, status: 'connecting' };
    },
    { pause: async () => {} },
  );
  const controller = new AbortController();
  const aborted = gate.wait(controller.signal);
  const pending = Promise.all([gate.wait(), gate.wait(), gate.wait()]);
  controller.abort();
  await assert.rejects(aborted, { name: 'AbortError' });
  await pending;
  assert.equal(gate.snapshot(), 'ready');
  await gate.wait();
  assert.equal(probes, 3);
});

test('an unavailable database eventually releases callers and a manual retry can recover', async () => {
  let online = false;
  const gate = createReadiness(async () => ({ dbConnected: online }), { attempts: 2, pause: async () => {} });
  await assert.rejects(gate.wait(), /could not connect/);
  assert.equal(gate.snapshot(), 'failed');
  online = true;
  await gate.wait();
  assert.equal(gate.snapshot(), 'ready');
});
test('one live activity takes precedence over all other indicators', () => {
  const state = (kind, content, notes, calls, connection) =>
    replyActivity(livePresentation(kind, content), notes, calls, connection);
  assert.equal(state('think', '', ''), 'thinking');
  assert.equal(state('normal', '', 'notes'), 'thinking');
  assert.equal(state('think', '  ', 'notes'), 'thinking');
  assert.equal(state('search', '', 'notes'), 'thinking');
  assert.equal(state('think', 'Hi', 'notes'), 'answer');
  assert.equal(state('think', '```chart\n{', 'notes'), 'generation');
  assert.equal(state('3d', '```3d\n<html>', 'notes'), 'generation');
  assert.equal(state('think', '', 'notes', [{ status: 'running' }]), 'tool');
  assert.equal(state('think', '', 'notes', [], 'offline'), 'connection');
});
test('first answer freezes thinking time and stopped jobs retain accessible notes', () => {
  const run = createGeneration('text', 'think', []);
  run.transition('streaming');
  run.push({ reasoning: 'Checking facts.' });
  run.push({ content: 'First' });
  run.resume();
  const time = run.getSnapshot().thinkingMs;
  run.push({ content: ' sentence.' });
  const saved = finishReply(run, 'stopped');
  assert.ok(time > 0);
  assert.equal(saved.thinkingMs, time);
  assert.equal(saved.thinking, 'Checking facts.');
  assert.equal(saved.content, 'First sentence. [Stopped]');
});
