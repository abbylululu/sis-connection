import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSchema, initialDemo, twinReply } from '../src/lib/curious-demo.ts';
import { emptyPortrait, portraitFragments, journalContext, publicJournal, suggestedPreferences, followupInputSchema } from '../src/lib/portrait.ts';
import { modelFollowup, modelSettings } from '../src/lib/profile-followup.ts';

test('previous local profiles, conversations and invitations survive adding portrait dimensions', () => {
  const old = Object.fromEntries(Object.entries(initialDemo).filter(([key]) => !['portrait', 'journal'].includes(key)));
  const fragment = { id: 'old', label: '我的故事', text: 'OLD_STORY', scope: 'private' };
  const loaded = demoSchema.parse({ ...old, fragments: [fragment], published: true });
  assert.deepEqual(loaded.fragments, [fragment]);
  assert.equal(loaded.published, true);
  assert.equal(loaded.portrait.interests.length, 0);
  assert.deepEqual(loaded.journal, []);
  assert.ok(Object.values(loaded.portrait.fields).every(value => value.scope === 'private'));
});
test('a hierarchical interest is preserved and activity suggestions are not silently adopted', () => {
  const portrait = emptyPortrait();
  portrait.interests.push({ id: 'run', path: ['运动', '跑步', '越野跑'], experience: '正在入门', scope: 'public' });
  assert.equal(portraitFragments(portrait)[0].text, '运动 → 跑步 → 越野跑 · 正在入门');
  assert.ok(suggestedPreferences(portrait.interests).activities.includes('短距离越野体验'));
  assert.deepEqual(portrait.fields.activities.values, []);
});
const makeNote = (id, visibility, allowTwin) => ({ id, visibility, allowTwin, text: '记下日常中的 '+id, kind: '日常碎片', tags: [], createdAt: '2026-12-06T00:00:00.000Z', updatedAt: '2026-12-06T00:00:00.000Z' });
test('public display and twin authorization are independent, including retraction', () => {
  const entries = [makeNote('PUBLIC_ONLY', 'public', false), makeNote('TWIN_ONLY', 'private', true), makeNote('PRIVATE_ONLY', 'private', false)];
  assert.deepEqual(publicJournal(entries).map(note => note.id), ['PUBLIC_ONLY']);
  const context = journalContext(entries);
  assert.equal(context.length, 1);
  assert.ok(context[0].text.includes('TWIN_ONLY'));
  const person = { id: 'self', name: '我', initial: '我', tags: [], interest: '', hook: '', fragments: context };
  assert.ok(twinReply(person, '最近有什么想法？').text.includes('TWIN_ONLY'));
  assert.ok(!twinReply(person, '介绍你自己').text.includes('PRIVATE_ONLY'));
  const revoked = entries.map(note => ({ ...note, allowTwin: false }));
  assert.equal(twinReply({ ...person, fragments: journalContext(revoked) }, '最近有什么想法？').boundary, true);
});
test('only explicit allowed dimensions and the chosen snippet may reach the model', async () => {
  assert.equal(followupInputSchema.safeParse({ dimension: 'age', text: 'sufficient input text', useModel: true }).success, false);
  assert.equal(followupInputSchema.safeParse({ dimension: 'note', text: 'sufficient input text', useModel: true, entireProfile: 'PRIVATE' }).success, false);
  let sent;
  const result = await modelFollowup({ dimension: 'interests', text: '上周第一次越野跑，我一直在观察路边的植物。', useModel: true }, { key: 'test-key', model: 'test-model', base: 'https://model.example/v1' }, async (_url, options) => {
    sent = JSON.parse(options.body);
    return Response.json({ choices: [{ message: { content: JSON.stringify({ question: '哪一种观察让你最想和新朋友分享？', options: ['沿途的植物', '一起慢慢跑的节奏'] }) } }] });
  });
  const input = JSON.parse(sent.messages[1].content);
  assert.deepEqual(Object.keys(input).sort(), ['dimension', 'selectedText']);
  assert.equal(result.options.length, 2);
  assert.ok(!JSON.stringify(sent).includes('test-key'));
});
test('existing DeepSeek configuration is reused without a second API key', () => {
  const config = modelSettings({ DEEPSEEK_API_KEY: 'test-only' });
  assert.equal(config.key, 'test-only');
  assert.equal(config.base, 'https://api.deepseek.com');
});
test('model errors and malformed output do not become profile facts', async () => {
  const input = { dimension: 'note', text: '这是一段用户自己选中并允许追问的日常记录。', useModel: true };
  const config = { key: 'test-only', model: 'test-model', base: 'https://model.example' };
  await assert.rejects(modelFollowup(input, config, async () => new Response('', { status: 429 })));
  await assert.rejects(modelFollowup(input, config, async () => Response.json({ choices: [{ message: { content: '{"personality":"invented"}' } }] })));
});
