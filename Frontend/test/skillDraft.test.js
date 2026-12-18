import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareSkill } from '../src/utils/skillDraft.js';

const draft = { name: 'Quick Notes!', slug: '', instructions: 'Write notes.', variables: [], references: [], triggers: [' a ', ''] };

test('editor prepares slash commands and validates before sending', () => {
  assert.equal(prepareSkill(draft).slug, 'quick-notes');
  assert.deepEqual(prepareSkill(draft).triggers, ['a']);
  assert.equal(prepareSkill({ ...draft, slug: '/My Notes' }).slug, 'my-notes');
  assert.equal(prepareSkill({ ...draft, name: '3D shapes' }).slug, 'skill-3d-shapes');
  assert.throws(() => prepareSkill({ ...draft, instructions: ' ' }), /instructions/);
  assert.throws(() => prepareSkill(draft, [{ slug: 'quick-notes' }]), /in use/);
  assert.equal(prepareSkill({ ...draft, _id: 'mine' }, [{ slug: 'quick-notes', _id: 'mine' }]).slug, 'quick-notes');
});
