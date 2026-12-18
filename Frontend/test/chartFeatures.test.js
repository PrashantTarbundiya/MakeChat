import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsFullChart } from '../src/utils/chartFeatures.js';

test('common plots and graph previews can share the smaller renderer', () => {
  for (const type of ['bar', 'pie', 'graph', 'line', 'scatter']) {
    assert.equal(needsFullChart({ series: { type, data: [] } }), false);
  }
  assert.equal(needsFullChart({ series: [{ type: 'bar' }, { type: 'line' }], radar: undefined }), false);
});

test('specialized charts and optional components use the complete renderer', () => {
  const series = [{ type: 'bar' }];
  for (const option of [
    { series: [...series, { type: 'heatmap' }] },
    { series: { type: 'map', map: 'world' } },
    { series, dataZoom: [{}] },
    { series, toolbox: {} },
    { series, dataset: { transform: { type: 'filter' } } },
    { series: { type: 'line', markLine: { data: [] } } },
    { series: { type: 'bar', coordinateSystem: 'polar' } },
  ])
    assert.equal(needsFullChart(option), true);
});
