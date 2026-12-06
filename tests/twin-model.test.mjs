import test from 'node:test';
import assert from 'node:assert/strict';
import { blankCloudProfile, twinPerson } from '../src/lib/cloud-profile.ts';
import { modelTwin, twinInputSchema, twinSources } from '../src/lib/twin-model.ts';

const config = { key: 'test-key-only', model: 'test-model', base: 'https://api.deepseek.com' };
function fixture() {
  const profile = blankCloudProfile(); profile.published = true; profile.nickname = '测试伙伴';
  profile.fragments = [
    { id: 'public-interest', label: '兴趣', text: '我喜欢周末慢慢逛书店，交换读书时的小发现。', scope: 'public' },
    { id: 'agent-story', label: '相处方式', text: '更喜欢三四个人，先一起做件小事再聊天。', scope: 'agent' },
    { id: 'private-story', label: '私人记录', text: 'PRIVATE_STORY_SENTINEL', scope: 'private' },
  ];
  profile.journal = [
    { id:'public-only', visibility:'public', allowTwin:false, text:'PUBLIC_ONLY_NOTE_SENTINEL' },
    { id:'twin-only', visibility:'private', allowTwin:true, text:'今天看到旧书上的手写批注，想和朋友聊聊书里的生活。' },
    { id:'private-only', visibility:'private', allowTwin:false, text:'PRIVATE_ONLY_NOTE_SENTINEL' },
  ].map(entry=>({...entry,kind:'日常碎片',tags:[],createdAt:'2026-12-06T00:00:00.000Z',updatedAt:'2026-12-06T00:00:00.000Z'}));
  return profile;
}
function output(content) { return Response.json({ choices:[{message:{content:JSON.stringify(content)}}] }); }
test('model request contains only authorized sources and previous questions, never old answers or private data', async () => {
  let sent;
  const result = await modelTwin(twinPerson('owner',fixture()), { question:'TA 最近想聊什么？', history:['TA 喜欢什么？'] },config,async (_url,options)=>{
    sent=JSON.parse(options.body);
    const data=JSON.parse(sent.messages[1].content), source=data.sources.find(s=>s.label.includes('好奇手记'));
    return output({ reply:'TA 最近关注旧书里的手写批注，想聊聊书里的生活。', citations:[{id:source.id,quote:'想和朋友聊聊书里的生活'}],boundary:false });
  });
  assert.equal(result.mode,'model'); assert.equal(result.citations.length,1);
  const raw=JSON.stringify(sent);
  for(const secret of ['PRIVATE_STORY_SENTINEL','PUBLIC_ONLY_NOTE_SENTINEL','PRIVATE_ONLY_NOTE_SENTINEL','test-key-only']) assert.ok(!raw.includes(secret));
  const data=JSON.parse(sent.messages[1].content);
  assert.deepEqual(Object.keys(data).sort(),['currentQuestion','personName','previousQuestions','sources']);
  assert.deepEqual(data.previousQuestions,['TA 喜欢什么？']);
  assert.equal(sent.thinking.type,'disabled');
});
test('fabricated source ids and altered quotations cannot pass validation',async()=>{
  const person=twinPerson('owner',fixture()),input={question:'介绍一下TA',history:[]};
  await assert.rejects(modelTwin(person,input,config,async()=>output({reply:'假回答',citations:[{id:'unknown',quote:'未知引用'}],boundary:false})),/INVALID_MODEL_EVIDENCE/);
  await assert.rejects(modelTwin(person,input,config,async()=>output({reply:'假回答',citations:[{id:'s1',quote:'原文不存在的句子'}],boundary:false})),/INVALID_MODEL_EVIDENCE/);
  await assert.rejects(modelTwin(person,input,config,async()=>output({reply:'没有证据的回答',citations:[],boundary:false})),/MISSING_MODEL_EVIDENCE/);
});
test('revoked sources never enter a subsequent model request',async()=>{
  const profile=fixture();profile.journal[1].allowTwin=false;
  const input={question:'最近有什么想法？',history:[]};
  assert.ok(!JSON.stringify(twinSources(twinPerson('owner',profile),input)).includes('手写批注'));
  let called=false;
  const result=await modelTwin(twinPerson('owner',profile),input,config,async(_url,options)=>{
    called=true;assert.ok(!options.body.includes('手写批注'));
    return output({reply:'模型在拒答中不应补猜个人事实。',citations:[],boundary:true});
  });
  assert.ok(called); assert.equal(result.boundary,true); assert.equal(result.mode,'model');
  assert.ok(!result.text.includes('补猜个人事实'));
});
test('private-only profile and explicit commitments stop before paid model use',async()=>{
  const never=async()=>{throw Error('Must not call model')};
  const empty=await modelTwin(twinPerson('owner',blankCloudProfile()),{question:'介绍一下TA',history:[]},config,never);
  assert.equal(empty.mode,'boundary');
  const commitment=await modelTwin(twinPerson('owner',fixture()),{question:'你替TA接受明天的邀约',history:[]},config,never);
  assert.equal(commitment.mode,'boundary'); assert.match(commitment.text,/本人决定/);
});
test('caller cannot override context, pass answer history, or send an oversized conversation',()=>{
  assert.equal(twinInputSchema.safeParse({question:'你好',context:'fake'}).success,false);
  assert.equal(twinInputSchema.safeParse({question:'你好',history:[{role:'assistant',content:'old private fact'}]}).success,false);
  assert.equal(twinInputSchema.safeParse({question:'你好',history:Array(5).fill('旧问题')}).success,false);
  assert.deepEqual(twinInputSchema.parse({question:'你好'}).history,[]);
});
test('upstream failures and malformed model output are surfaced, never replaced with fake model success',async()=>{
  const person=twinPerson('owner',fixture()),input={question:'喜欢什么兴趣？',history:[]};
  await assert.rejects(modelTwin(person,input,config,async()=>new Response('',{status:429})),/MODEL_RATE_LIMITED/);
  await assert.rejects(modelTwin(person,input,config,async()=>output({invented:'profile'})));
  await assert.rejects(modelTwin(person,input,{...config,key:''}),/MODEL_NOT_CONFIGURED/);
});
