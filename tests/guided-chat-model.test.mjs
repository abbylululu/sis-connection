import test from 'node:test';
import assert from 'node:assert/strict';
import { attachGuidedFollowup, modelGuidedFollowup } from '../src/lib/guided-chat-model.ts';
import { decodeGuidedAnswer, encodeGuidedAnswer, guidedInputSchema, nextGuidedPrompt, presentInterview, sameGuidedInput } from '../src/lib/guided-chat.ts';
import { emptyPortrait } from '../src/lib/portrait.ts';
const config = { key:'test-key',model:'deepseek-flash',base:'https://api.deepseek.com' };
const requestId='00000000-0000-4000-8000-000000000001';
function fixture() {
  const detail={session:{status:'active',version:0},turns:[]};const prompt=nextGuidedPrompt(detail);
  const input={promptId:prompt.id,selected:['跑步 / 越野'],note:'上周第一次越野跑，最喜欢沿途看看植物',skipped:false,modelConsent:true};
  const encoded=encodeGuidedAnswer(prompt,input);const turn={id:requestId,question:'SQL scaffold',answer:encoded,turn_no:1};
  return {input,encoded,answer:decodeGuidedAnswer(encoded),detail:{...detail,turns:[turn]},next:nextGuidedPrompt({...detail,turns:[turn]})};
}
function response(output={question:'下次跑步时，你想怎样和新朋友一起观察植物？',options:['遇见植物就停一下','边散步边交换发现','先各自观察再分享']}) {return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});}
test('model receives only the current answer and dimension names',async()=>{
  const f=fixture();let sent;
  const prompt=await modelGuidedFollowup({...f.answer,privateJournal:'PRIVATE_NOT_SENT'},f.next,['activities'],requestId,config,async(url,init)=>{assert.equal(url,'https://api.deepseek.com/chat/completions');sent=JSON.parse(init.body);return response();});
  const input=JSON.parse(sent.messages[1].content);
  assert.deepEqual(Object.keys(input).sort(),['answer','currentDimension','missingDimensions','targetDimension']);assert.deepEqual(input.answer,{selected:f.input.selected,note:f.input.note});assert.doesNotMatch(JSON.stringify(sent),/PRIVATE_NOT_SENT/);assert.equal(prompt.source,'model');assert.equal(prompt.dimension,'activities');
});
test('generated question persists across refresh and changed profile without another call',async()=>{
  const f=fixture();let calls=0;const stored=await attachGuidedFollowup(f.encoded,f.next,['activities'],requestId,config,async()=>{calls++;return response();});const saved=decodeGuidedAnswer(stored);
  const detail={...f.detail,turns:[{...f.detail.turns[0],answer:stored}]};const profile=emptyPortrait();profile.fields.activities.values=['已经选择'];
  assert.equal(saved.modelOutcome,'model');assert.deepEqual(nextGuidedPrompt(detail,profile),saved.nextPrompt);assert.deepEqual(presentInterview(detail,profile).prompt,saved.nextPrompt);assert.equal(calls,1);
  assert.throws(()=>encodeGuidedAnswer(saved.nextPrompt,{promptId:saved.nextPrompt.id,selected:['伪造选项'],note:'',skipped:false,modelConsent:true}));
});
test('no consent, empty text, skipped answers and final round do not invoke model',async()=>{
  const f=fixture();let calls=0;const fetcher=async()=>{calls++;return response();};
  for(const change of [{modelConsent:false},{note:''},{note:'',selected:[],skipped:true}]) {const saved=decodeGuidedAnswer(await attachGuidedFollowup(JSON.stringify({...f.answer,...change}),f.next,[],requestId,config,fetcher));assert.equal(saved.modelOutcome,'rule');}
  assert.equal(decodeGuidedAnswer(await attachGuidedFollowup(f.encoded,null,[],requestId,config,fetcher)).modelOutcome,'complete');assert.equal(calls,0);
});
test('network, malformed output, sensitive questions, missing key and limits retain the answer with explicit fallback',async()=>{
  const f=fixture();
  for(const fetcher of [async()=>{throw Error('network');},async()=>new Response('',{status:429}),async()=>response({question:'你想参加什么活动？',options:['相同','相同']}),async()=>response({question:'请告诉我你的家庭住址？',options:['甲','乙']}),async()=>Response.json({choices:[{message:{content:'not json'}}]})]) {const saved=decodeGuidedAnswer(await attachGuidedFollowup(f.encoded,f.next,[],requestId,config,fetcher));assert.equal(saved.modelOutcome,'fallback');assert.equal(saved.note,f.input.note);assert.match(saved.nextPrompt.hint,/AI 追问没有完成/);}
  const forbidden=async()=>{throw Error('must not call');};assert.equal(decodeGuidedAnswer(await attachGuidedFollowup(f.encoded,f.next,[],requestId,{...config,key:''},forbidden)).modelOutcome,'fallback');assert.equal(decodeGuidedAnswer(await attachGuidedFollowup(f.encoded,f.next,[],requestId,config,forbidden,true)).modelOutcome,'fallback');
});
test('clients cannot supply generated prompts and replay validation includes consent',()=>{const f=fixture();assert.equal(guidedInputSchema.safeParse({...f.input,nextPrompt:f.next}).success,false);assert.equal(sameGuidedInput(f.answer,f.input),true);assert.equal(sameGuidedInput(f.answer,{...f.input,modelConsent:false}),false);});
