import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMap } from '../src/utils/mapReply.js';
import { livePresentation, interruptedText } from '../src/utils/generationProgress.js';

const sample =
  '{"query":"Nirma University, Ahmedabad, India","lat":23.1159,"lng":72.5236,"zoom":15,"markers":[{"lat":23.1159,"lng":72.5236,"popup":"Nirma University"}]}';
test('raw Nirma reply and an echoed prompt resolve to the same pin as a tagged map', () => {
  const expected = parseMap(sample, true);
  assert.equal(expected.center.lat, 23.1159);
  assert.equal(expected.center.lng, 72.5236);
  assert.equal(expected.zoom, 15);
  assert.equal(expected.markers[0].popup, 'Nirma University');
  assert.deepEqual(parseMap(sample), expected);
  assert.deepEqual(parseMap('[Map: Nirma University]\n**Thought for 12s**\n' + sample), expected);
});
test('skip regular JSON and invalid data while preserving zero coordinates and multiple markers', () => {
  assert.equal(parseMap('{"query":"planned","status":true}'), null);
  assert.equal(parseMap('{"lat":1,"lng":2}'), null);
  assert.equal(parseMap('{"lat":91,"lng":181,"zoom":10}', true), null);
  assert.equal(parseMap('{"lat":null,"lng":false}', true), null);
  assert.equal(parseMap('{"query":"London"}', true).query, 'London');
  const data = parseMap('{"lat":"0","lng":0,"zoom":99,"markers":[{"lat":0,"lng":1},{"lat":1,"lng":0},null]}');
  assert.equal(data.center.lat, 0);
  assert.equal(data.markers.length, 2);
  assert.equal(data.zoom, 19);
});
test('raw and JSON fenced map streams hide unfinished coordinates until the reply completes', () => {
  for (const prefix of ['', '```json\n', '```map\n']) {
    const partial = prefix + sample.slice(0, -2);
    assert.deepEqual(livePresentation('map', partial), { kind: 'map', stage: 'building' });
    assert.equal(interruptedText('map', partial), '');
    assert.equal(livePresentation('map', prefix + sample + (prefix ? '\n```' : '')).stage, 'received');
  }
  assert.deepEqual(livePresentation('normal', '{"example":true}'), { text: '{"example":true}' });
});
