import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGeneration, finishReply } from '../src/utils/generation.js';
import { generationKind, livePresentation } from '../src/utils/generationProgress.js';

test('identify the requested output before receiving the first byte', () => {
  for (const [prompt, kind] of [
    ['[3D: city]', '3d'],
    ['[Diagram: flow]', 'diagram'],
    ['[Map: London]', 'map'],
    ['[File:pdf] report', 'file'],
    ['chart of users', 'chart'],
    ['knowledge graph', 'graph'],
    ['a 3d model', '3d'],
  ]) {
    assert.equal(generationKind('text', 'normal', prompt), kind);
  }
  for (const [model, kind] of [
    ['bytez-image', 'image'],
    ['bytez-video', 'video'],
    ['flux-tts', 'audio'],
  ]) {
    assert.equal(generationKind(model, 'normal', 'chart of users'), kind);
  }
});
test('partial renderers stay out of Markdown while the front of the response remains visible', () => {
  for (const [tag, kind] of [
    ['chart', 'chart'],
    ['bento', 'dashboard'],
    ['csv', 'table'],
    ['map', 'map'],
    ['mermaid', 'diagram'],
    ['3d', '3d'],
  ]) {
    const content = 'See below.\n```' + tag + '\n{"abc":';
    const view = livePresentation('normal', content);
    assert.equal(view.text, 'See below.');
    assert.equal(view.kind, kind);
    assert.equal(view.stage, 'building');
    assert.equal(livePresentation('normal', content + '\n```').stage, 'received');
  }
  const code = '```js\nconsole.log(1)';
  assert.deepEqual(livePresentation('normal', code), { text: code });
  assert.deepEqual(livePresentation('image', 'Error: service failed'), { text: 'Error: service failed' });
});
test('stop and checkpoint avoid sending incomplete scenes to the viewer', () => {
  const run = createGeneration('text', 'normal', [], '[3D: model]');
  run.transition('streaming');
  run.push({ content: '```3d\nnew THREE.BoxGeometry(1,1,1);' });
  assert.equal(livePresentation(run.kind, run.partial().content).kind, '3d');
  run.push({ content: '\nnew THREE.MeshBasicMaterial();' });
  run.resume();
  assert.equal(livePresentation(run.kind, run.getSnapshot().content).detail, '1 shape · 1 material');
  assert.equal(run.partial().content, '');
  assert.equal(finishReply(run, 'stopped').content, '[Stopped]');
});
test('streamed graph counts update without parsing partial JSON', () => {
  const prefix = '[KNOWLEDGE_GRAPH]{"nodes":[{"id":"a"}';
  assert.equal(livePresentation('normal', prefix).detail, '1 node');
  assert.equal(
    livePresentation('normal', prefix + ',{"id":"b"}],"links":[{"source":"a"').detail,
    '2 nodes · 1 link',
  );
});
test('audio metadata survives background resume but never reaches a saved reply', () => {
  const run = createGeneration('flux-tts', 'normal', []);
  run.transition('streaming');
  run.push({ content: '<div class="loader-box">old loader</div>' });
  run.push({ progress: { stage: 'receiving', bytes: 2048 } });
  run.resume();
  assert.equal(run.getSnapshot().progress.bytes, 2048);
  assert.equal(run.getSnapshot().content, '');
  const media = '<div class="media-container"><audio controls></audio></div>';
  run.push({ content: media });
  const reply = finishReply(run, 'completed');
  assert.equal(reply.content, media);
  assert.ok(!('progress' in reply));
  assert.deepEqual(reply.versions, [media]);
});
