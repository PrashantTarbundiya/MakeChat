import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linksFor, scene, cards } from '../src/utils/visuals.js';
test('shared scene and canvas data is bounded and inert', () => {
  assert.equal(scene('<script>'), null);
  const s = scene('{"shapes":[{"type":"bad","pos":[1000],"color":"url()"}]}');
  assert.deepEqual(s.shapes[0].pos, [10, 0, 0]);
  assert.equal(s.shapes[0].type, 'box');
  assert.deepEqual(cards('{}'), []);
  assert.equal(cards('[{"content":"ok"}]')[0].content, 'ok');
});
test('brain connects sources through shared terms', () => {
  const rows = ['solar orbit', 'planet orbit', 'irrelevant'].map((text) => ({ text, title: '' }));
  assert.deepEqual(linksFor(rows), [{ i: 1, j: 0, shared: ['orbit'] }]);
});
