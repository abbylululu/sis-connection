import test from 'node:test';
import assert from 'node:assert/strict';
import { blankCloudProfile, publicPerson, twinPerson, saveProfileSchema } from '../src/lib/cloud-profile.ts';
import { twinReply } from '../src/lib/curious-demo.ts';

function fixture() {
  const data = blankCloudProfile(); data.published = true;
  data.portrait.fields.city = { values: ['上海'], custom: '', scope: 'public' };
  data.portrait.fields.occupation = { values: [], custom: 'PRIVATE_OCCUPATION', scope: 'private' };
  data.fragments = [{ id: 'extra', label: '兴趣故事', text: 'AGENT_STORY', scope: 'agent' }];
  data.journal = [
    { id: 'private', text: 'PRIVATE_NOTE', visibility: 'private', allowTwin: false },
    { id: 'public', text: 'PUBLIC_ONLY_NOTE', visibility: 'public', allowTwin: false },
    { id: 'twin', text: 'TWIN_ONLY_NOTE', visibility: 'private', allowTwin: true },
  ].map(entry => ({ ...entry, kind: '日常碎片', tags: [], createdAt: '2026-12-06T03:00:00.000Z', updatedAt: '2026-12-06T03:00:00.000Z' }));
  return data;
}
test('public API projection removes private answers and twin-only stories at the data level', () => {
  const raw = JSON.stringify(publicPerson('owner', fixture()));
  assert.ok(raw.includes('上海')); assert.ok(raw.includes('PUBLIC_ONLY_NOTE'));
  for (const secret of ['PRIVATE_OCCUPATION','PRIVATE_NOTE','TWIN_ONLY_NOTE','AGENT_STORY']) assert.ok(!raw.includes(secret));
});
test('twin context requires independent journal consent, regardless of visibility', () => {
  const raw = JSON.stringify(twinPerson('owner', fixture()));
  assert.ok(raw.includes('TWIN_ONLY_NOTE')); assert.ok(raw.includes('AGENT_STORY'));
  for (const secret of ['PRIVATE_OCCUPATION','PRIVATE_NOTE','PUBLIC_ONLY_NOTE']) assert.ok(!raw.includes(secret));
});
test('revocation removes the source from subsequent twin answers', () => {
  const data = fixture();
  assert.match(twinReply(twinPerson('owner', data), '最近有什么想法').text, /TWIN_ONLY_NOTE/);
  data.journal.find(entry => entry.id === 'twin').allowTwin = false;
  assert.doesNotMatch(twinReply(twinPerson('owner', data), '最近有什么想法').text, /TWIN_ONLY_NOTE/);
  data.published = false;
  assert.doesNotMatch(JSON.stringify(twinPerson('owner', data)), /AGENT_STORY|上海/);
});
test('save payload rejects forged owner field, duplicate IDs, and social demo data', () => {
  const request = { expectedOwnerId: crypto.randomUUID(), expectedRevision: 0, mutationId: crypto.randomUUID(), data: fixture() };
  assert.ok(saveProfileSchema.safeParse(request).success);
  assert.ok(!saveProfileSchema.safeParse({ ...request, ownerId: crypto.randomUUID() }).success);
  assert.ok(!saveProfileSchema.safeParse({ ...request, data: { ...request.data, requests: [] } }).success);
  request.data.journal.push(request.data.journal[0]);
  assert.ok(!saveProfileSchema.safeParse(request).success);
});
