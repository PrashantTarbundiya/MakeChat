import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCSV } from '../src/utils/fileGenerators.js';

test('CSV exports preserve object fields, commas and quotes without a browser global', () => {
  const { content } = generateCSV([{ title: 'A, B', label: '"example"' }]);
  assert.equal(content, 'title,label\r\n"A, B","""example"""');
  assert.equal(generateCSV(['a,b', 'c']).content, '"a,b"\r\nc');
  assert.equal(generateCSV([]).content, '');
});
