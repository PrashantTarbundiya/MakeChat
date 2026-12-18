import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeneration, finishReply } from '../src/utils/generation.js';
import { livePresentation, replyActivity } from '../src/utils/generationProgress.js';

test('connector planning has one indicator and only pre-action errors offer retry', () => {
  const progress = { kind: 'connector', stage: 'waiting_for_model' };
  const view = livePresentation('think', '', progress);
  assert.equal(view.kind, 'connector');
  assert.equal(replyActivity(view, '', []), 'generation');
  assert.equal(replyActivity(view, '', [{ status: 'pending' }]), 'tool');
  for (const ran of [false, true]) {
    const run = createGeneration('nemotron-super', 'normal', []);
    run.transition('streaming');
    run.push({ progress });
    if (ran) run.push({ toolResult: { status: 'success' } });
    run.push({ content: 'Timed out', retryConnector: true });
    const result = finishReply(run, 'completed');
    assert.equal(Boolean(result.retryConnector), !ran);
    assert.equal(result.model, 'nemotron-super');
    assert.equal(result.content, 'Timed out');
  }
});
