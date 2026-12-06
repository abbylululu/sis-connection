import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPortrait, fieldKeys, portraitSchema, portraitFragments, standardPortraitForSharing } from '../src/lib/portrait.ts';

test('loading old private dimensions does not publish them; one explicit publication shares all ten dimensions', () => {
  const old = emptyPortrait();
  for (const key of fieldKeys) old.fields[key] = { values: [`${key} answer`], custom: '', scope: 'private' };
  old.interests = [{ id: 'hobby', path: ['运动', '跑步', '越野跑'], experience: '正在入门', scope: 'private' }];
  const loaded = portraitSchema.parse(old);
  assert.ok(portraitFragments(loaded).every((fragment) => fragment.scope === 'private'));
  const published = standardPortraitForSharing(loaded);
  assert.equal(portraitFragments(published).length, 10);
  assert.ok(portraitFragments(published).every((fragment) => fragment.scope === 'public'));
  assert.ok(portraitFragments(loaded).every((fragment) => fragment.scope === 'private'));
  assert.deepEqual(published.interests[0].path, old.interests[0].path);
});

test('unanswered dimensions remain empty through overall publication', () => {
  const draft = emptyPortrait();
  draft.fields.city = { values: ['杭州'], custom: '', scope: 'private' };
  const published = standardPortraitForSharing(draft);
  assert.deepEqual(portraitFragments(published).map((fragment) => fragment.label), ['所在地']);
  assert.deepEqual(published.fields.age.values, []);
  assert.equal(published.fields.age.custom, '');
  assert.deepEqual(published.interests, []);
});
