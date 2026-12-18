import { test } from 'node:test';
import assert from 'node:assert/strict';
import { artifactFrom, branchMessages } from '../src/utils/workspace.js';
test('branches stop at selected version without attachment ownership or approvals', () => {
  const messages = [
    { role: 'user', content: 'ask', filePublicId: 'file' },
    { role: 'assistant', content: 'ok', toolCalls: [{}], versions: ['other'] },
    { role: 'user', content: 'later' },
  ];
  const branch = branchMessages(messages, 1);
  assert.equal(branch.length, 2);
  assert.equal(branch[0].filePublicId, undefined);
  assert.equal(branch[1].toolCalls, undefined);
  assert.equal(messages.length, 3);
});
test('artifact isolates a fenced source file', () => {
  const item = artifactFrom('Text\n```html\n<h1>Welcome</h1>\n```');
  assert.equal(item.language, 'html');
  assert.equal(item.content.trim(), '<h1>Welcome</h1>');
});

import { visualKind, canvasPoint, fitBoard, nextSlot } from '../src/utils/workspace.js';
import { cards, validGeometry } from '../src/utils/visuals.js';
import { chartOption } from '../src/utils/workspaceChart.js';

test('scene extraction prefers the model over a preceding code sample', () => {
  const html = '<html><script>const scene=new THREE.Scene();</script></html>';
  const a = artifactFrom('```js\nconst x=0;\n```\n```html\n' + html + '\n```');
  assert.equal(a.language, '3d');
  assert.equal(a.content.trim(), html);
  assert.equal(visualKind('html', html), '3d');
  assert.equal(visualKind('html', '<html><p>hello</p></html>'), null);
  const mol = { type: 'molecule', atoms: [{ element: 'H', pos: [0, 0, 0] }] };
  assert.equal(artifactFrom(JSON.stringify(mol)).language, '3d');
  assert.ok(validGeometry(mol));
  assert.equal(validGeometry({ ...mol, bonds: [[0, 9]] }), false);
});
test('a Canvas snapshot retains a large chart and converts drops into panned and scaled coordinates', () => {
  const content = JSON.stringify({ series: [{ type: 'line', data: Array(12000).fill(67) }] });
  const pos = canvasPoint(225, 500, { left: 25, top: 20 }, { x: -50, y: 80, z: 2 });
  assert.deepEqual(pos, { x: 125, y: 200 });
  const rows = cards(JSON.stringify([{ ...pos, name: 'Graph', content, id: 'a' }]));
  assert.equal(rows[0].content, content);
  assert.equal(rows[0].id, 'a');
  const view = fitBoard([...rows, { x: -1000, y: -200 }], 800, 480);
  assert.ok(view.x - 1000 * view.z >= 0 && view.y - 200 * view.z >= 0);
  assert.ok(view.x + 423 * view.z <= 800 && view.y + 448 * view.z <= 480);
});
test('knowledge graph nodes and edges map to interactive chart data', () => {
  const graph = {
    nodes: [
      { id: 1, label: 'Earth' },
      { id: 2, label: 'Moon' },
    ],
    edges: [{ from: 1, to: 'Moon' }],
  };
  const source = artifactFrom(
    '[KNOWLEDGE_GRAPH]\n```json\n' + JSON.stringify(graph) + '\n```\n[/KNOWLEDGE_GRAPH]',
  );
  assert.equal(source.language, 'graph');
  const option = chartOption(source.content);
  assert.equal(option.tooltip.renderMode, 'richText');
  assert.equal(option.series[0].draggable, true);
  assert.deepEqual(option.series[0].links, [{ source: '1', target: '2', name: '' }]);
  const chart = chartOption(
    '{"tooltip":{"renderMode":"html"},"series":[{"type":"bar","data":[2,3]},{"type":"line","data":[4,5]}]}',
  );
  assert.equal(chart.series.length, 2);
  assert.equal(chart.tooltip.renderMode, 'richText');
});
test('automatic card placement avoids overlaps after drag and zoom', () => {
  const rows = [{ x: 106, y: 35 }];
  for (let i = 0; i < 7; i++) {
    const next = nextSlot(rows, 720, { x: 50, y: -43, z: 1.1 });
    assert.ok(rows.every((row) => Math.abs(row.x - next.x) >= 298 || Math.abs(row.y - next.y) >= 248));
    rows.push(next);
  }
});
