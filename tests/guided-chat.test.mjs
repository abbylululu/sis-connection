import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeGuidedAnswer, encodeGuidedAnswer, nextGuidedPrompt, presentInterview, profileFromGuidedTurns } from '../src/lib/guided-chat.ts';
import { answerSchema, createInterviewSchema } from '../src/lib/interview-schema.ts';
import { emptyPortrait, fieldKeys } from '../src/lib/portrait.ts';

const blank = () => ({ session: { id: 'session', status: 'active', version: 0 }, turns: [] });
function add(detail, prompt, selected = [], note = '', skipped = false) {
  const answer = encodeGuidedAnswer(prompt, { promptId: prompt.id, selected, note, skipped });
  return { ...detail, turns: [...detail.turns, { id: String(detail.turns.length), question: 'Legacy SQL scaffold', answer, next_question: 'Legacy SQL scaffold', turn_no: detail.turns.length + 1 }] };
}
test('new chat needs no title and forged fields remain rejected', () => {
  const requestId = '00000000-0000-4000-8000-000000000001';
  assert.equal(createInterviewSchema.parse({ requestId }).title, '聊聊我');
  assert.equal(createInterviewSchema.safeParse({ requestId, owner_id: requestId }).success, false);
  assert.equal(answerSchema.safeParse({ requestId, expectedVersion: 0, guided: { promptId: '1:interests', selected: ['跑步 / 越野'], note: '', skipped: false } }).success, true);
  assert.equal(answerSchema.safeParse({ requestId, expectedVersion: 0, answer: 'Forged', guided: { promptId: '1:interests', selected: [], note: 'x', skipped: false } }).success, false);
});
test('keyword followups supplement specific dimensions and stop after three turns', () => {
  let chat = blank();
  let prompt = nextGuidedPrompt(chat);
  assert.equal(prompt.dimension, 'interests');
  chat = add(chat, prompt, ['跑步 / 越野']);
  prompt = nextGuidedPrompt(chat);
  assert.equal(prompt.dimension, 'activities');
  assert.match(prompt.question, /跑步/);
  chat = add(chat, prompt, ['公园轻松跑']);
  prompt = nextGuidedPrompt(chat);
  assert.equal(prompt.dimension, 'socialStyle');
  chat = add(chat, prompt, ['一对一慢慢聊']);
  assert.equal(nextGuidedPrompt(chat), null);
});
test('reading and games lead to distinct contextual questions', () => {
  const initial = nextGuidedPrompt(blank());
  const reading = nextGuidedPrompt(add(blank(), initial, ['阅读 / 逛书店']));
  const games = nextGuidedPrompt(add(blank(), initial, ['桌游 / 合作游戏']));
  assert.equal(reading.dimension, 'topics');
  assert.equal(games.dimension, 'socialStyle');
  assert.notEqual(reading.id, games.id);
});
test('short custom answers trigger keyword followups, skips make no inferred facts', () => {
  const initial = nextGuidedPrompt(blank());
  const writing = nextGuidedPrompt(add(blank(), initial, [], '最近想学手作'));
  assert.equal(writing.dimension, 'activities');
  assert.match(writing.question, /创作/);
  const skipped = add(blank(), initial, [], '', true);
  assert.equal(presentInterview(skipped).turns[0].answer, '这次先跳过');
  assert.equal(presentInterview(skipped).turns[0].guided.skipped, true);
});
test('question selection covers missing standard profile dimensions', () => {
  const portrait = emptyPortrait();
  portrait.interests = [{ id: 'interest', path: ['运动'], experience: '', scope: 'private' }];
  for (const key of fieldKeys) portrait.fields[key].values = ['已有回答'];
  for (const key of fieldKeys) {
    const candidate = structuredClone(portrait);
    candidate.fields[key].values = [];
    assert.equal(nextGuidedPrompt(blank(), candidate).dimension, key);
  }
});
test('only server-known prompt and choices are accepted; no long free-writing', () => {
  const prompt = nextGuidedPrompt(blank());
  const input = { promptId: prompt.id, selected: ['跑步 / 越野'], note: '', skipped: false };
  assert.throws(() => encodeGuidedAnswer(prompt, { ...input, promptId: 'forged' }));
  assert.throws(() => encodeGuidedAnswer(prompt, { ...input, selected: ['forged'] }));
  assert.throws(() => encodeGuidedAnswer(prompt, { ...input, selected: ['跑步 / 越野', '跑步 / 越野'] }));
  assert.throws(() => encodeGuidedAnswer(prompt, { ...input, skipped: true }));
  const requestId = '00000000-0000-4000-8000-000000000001';
  assert.equal(answerSchema.safeParse({ requestId, expectedVersion: 0, guided: { ...input, note: '字'.repeat(121) } }).success, false);
});
test('stored envelope restores actual prompt and answer; legacy text remains intact', () => {
  const prompt = nextGuidedPrompt(blank());
  const stored = add(blank(), prompt, ['跑步 / 越野'], '沿途看看植物');
  const restored = presentInterview(stored);
  assert.equal(restored.turns[0].question, prompt.question);
  assert.equal(restored.turns[0].answer, '跑步 / 越野；沿途看看植物');
  assert.equal(restored.turns[0].guided.dimension, 'interests');
  const old = { ...blank(), turns: [{ id: 'old', question: '从前的问题', answer: '原来的回答' }] };
  assert.deepEqual(presentInterview(old).turns, old.turns);
  assert.equal(decodeGuidedAnswer('{"kind":"curious-guided-answer-v1","invalid":true}'), null);
});
test('selected guided facts fill their own profile dimensions without inferring other facts', () => {
  let chat = blank();
  chat = add(chat, nextGuidedPrompt(chat), ['跑步 / 越野'], '在上海跑步的经历');
  chat = add(chat, nextGuidedPrompt(chat), ['公园轻松跑']);
  chat = add(chat, nextGuidedPrompt(chat), [], '', true);
  const old = emptyPortrait();
  const result = profileFromGuidedTurns(old, presentInterview(chat).turns);
  assert.deepEqual(result.interests[0].path, ['运动', '跑步']);
  assert.deepEqual(result.fields.activities.values, ['公园轻松跑']);
  assert.deepEqual(result.fields.city.values, []);
  assert.deepEqual(result.fields.socialStyle.values, []);
  assert.equal(old.interests.length, 0);
  assert.equal(result.step, 4);
});
test('structured envelopes are detected regardless of JSON whitespace, key order or escapes', () => {
  const prompt = nextGuidedPrompt(blank());
  const raw = encodeGuidedAnswer(prompt, { promptId: prompt.id, selected: ['跑步 / 越野'], note: '', skipped: false });
  const answer = JSON.parse(raw);
  const reordered = Object.fromEntries(Object.entries(answer).reverse());
  for (const candidate of [raw, ` \n${raw}\t `, JSON.stringify(reordered), JSON.stringify(reordered, null, 2), raw.replace('"kind"', '"\\u006bind"')]) {
    // The legacy answer API uses this exact predicate to reject structured
    // submissions, so none of these equivalent serializations bypass it.
    assert.deepEqual(decodeGuidedAnswer(candidate), answer);
  }
  assert.equal(decodeGuidedAnswer('普通文字回答'), null);
  assert.equal(decodeGuidedAnswer('{ "kind": "ordinary-json" }'), null);
});
