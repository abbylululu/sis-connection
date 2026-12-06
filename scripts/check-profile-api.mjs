// Run with a local server and --env-file=.env.local. Creates and deletes ONLY
// synthetic anonymous test users; no existing user records are queried.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { blankCloudProfile } from '../src/lib/cloud-profile.ts';
const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:3000';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const users = [], passes = [];
function check(value, label) { assert.ok(value, label); passes.push(label); console.log('PASS ' + label); }
function browser() {
  const jar = new Map();
  return { jar, async request(path, method = 'GET', body, extra = {}) {
    const response = await fetch(origin + path, { method, headers: { Origin: origin, 'Content-Type': 'application/json', Cookie: [...jar].map(([k,v]) => `${k}=${v}`).join('; '), ...extra }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(75000) });
    for (const cookie of response.headers.getSetCookie()) { const [name, ...rest] = cookie.split(';')[0].split('='); jar.set(name, rest.join('=')); }
    return { status: response.status, headers: response.headers, body: await response.json() };
  } };
}
try {
  const a = browser(), b = browser(), guest = browser();
  check((await guest.request('/api/profile')).status === 401, 'Private profile requires a verified identity');
  for (const client of [a,b]) {
    const identity = await client.request('/api/auth/anonymous','POST',{});
    assert.ok(identity.status === 201 || identity.status === 200, JSON.stringify(identity.body));
    client.ownerId = identity.body.user.id; users.push(client.ownerId);
    console.log('Created temporary identity ' + client.ownerId);
  }
  const data = blankCloudProfile(); data.nickname = '云端验证者'; data.published = true;
  data.portrait.fields.city = { values: ['上海'], custom: '', scope: 'public' };
  data.portrait.fields.occupation = { values: [], custom: 'PRIVATE_JOB_SENTINEL', scope: 'private' };
  data.fragments = [{ id: 'extra', label: '兴趣故事', text: 'AGENT_STORY_SENTINEL', scope: 'agent' }];
  data.journal = [
    { id: 'private-note', text: 'PRIVATE_NOTE_SENTINEL', visibility: 'private', allowTwin: false },
    { id: 'public-note', text: 'PUBLIC_NOTE_SENTINEL', visibility: 'public', allowTwin: false },
    { id: 'twin-note', text: '最近喜欢越野跑时观察沿途植物，想找朋友按舒服的节奏一起跑。TWIN_NOTE_SENTINEL', visibility: 'private', allowTwin: true },
  ].map(entry => ({ ...entry, kind: '日常碎片', tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
  const payload = { expectedOwnerId: a.ownerId, expectedRevision: 0, mutationId: crypto.randomUUID(), data };
  const saved = await a.request('/api/profile','PUT',payload);
  check(saved.status === 200 && saved.body.revision === 1, 'Profile and journal are written to Supabase');
  check((await a.request('/api/profile','PUT',payload)).body.revision === 1, 'Retrying the same save is idempotent');
  const read = await a.request('/api/profile');
  check(JSON.stringify(read.body.data) === JSON.stringify(saved.body.data), 'Fresh request restores the persisted full profile and journal');
  check(read.headers.get('cache-control').includes('no-store'), 'Private responses are not cached');
  const foreign = await b.request('/api/profile');
  check(foreign.body.revision === 0 && !JSON.stringify(foreign.body).includes('SENTINEL'), 'A second identity cannot see the first private profile');
  check((await b.request('/api/profile','PUT',payload)).status === 409, 'An identity switch cannot save another account draft');
  check((await a.request('/api/profile','PUT',{ ...payload, ownerId: b.ownerId })).status === 400, 'Forged ownership fields are rejected');
  check((await a.request('/api/profile','PUT',payload,{ Origin: 'https://foreign.invalid' })).status === 403, 'Foreign-origin writes are rejected');
  check((await a.request('/api/profile','PUT',{ ...payload, mutationId: crypto.randomUUID() })).status === 409, 'Stale versions cannot overwrite a newer draft');
  const publicView = await guest.request(`/api/people/${a.ownerId}`);
  const publicText = JSON.stringify(publicView.body);
  check(publicView.status === 200 && publicText.includes('PUBLIC_NOTE_SENTINEL') && !/PRIVATE_|TWIN_NOTE|AGENT_STORY/.test(publicText), 'Public network response excludes private and twin-only content');
  check((await guest.request(`/api/people/${a.ownerId}/twin`, 'POST', { question: '最近有什么想法？' })).status === 401, 'Model conversations require a verified identity');
  const twin = await b.request(`/api/people/${a.ownerId}/twin`, 'POST', { question: '最近有什么想法？' });
  check(twin.status === 200 && twin.body.mode === 'model' && twin.body.citations.some(entry => data.journal.some(note => note.allowTwin && note.text.includes(entry.quote))) && !/PRIVATE_|PUBLIC_NOTE/.test(JSON.stringify(twin.body)), 'Actual model twin uses only authorized cloud sources');
  check((await guest.request(`/api/people/${a.ownerId}/twin`,'POST',{ question: '最近的想法', context: 'forged facts' })).status === 400, 'Visitors cannot inject replacement twin context');
  const row = await admin.from('profile_drafts').select('items,revision').eq('owner_id',a.ownerId).eq('prompt_version','curious-profile-editor-v1').single();
  check(!row.error && row.data.items[0].data.journal.length === 3 && row.data.revision === 1, 'Independent database read confirms actual storage');
  const cookieText = [...a.jar].filter(([key])=>key.includes('-auth-token')).sort(([x],[y])=>x.localeCompare(y)).map(([,value])=>decodeURIComponent(value)).join('');
  const token = JSON.parse(Buffer.from(cookieText.slice('base64-'.length),'base64url').toString()).access_token;
  const headers = { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
  const rls = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/profile_drafts?select=id&owner_id=eq.${b.ownerId}`,{headers});
  check(rls.ok && (await rls.json()).length === 0,'Supabase RLS excludes other accounts directly');
  const directWrite = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/profile_drafts?owner_id=eq.${a.ownerId}`, { method:'PATCH',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({ revision:999 }) });
  check(directWrite.status === 401 || directWrite.status === 403,'Browser tokens cannot bypass server validation to write drafts');
  data.journal.find(entry=>entry.id==='twin-note').allowTwin=false;
  const revocation = await a.request('/api/profile','PUT',{...payload,expectedRevision:1,mutationId:crypto.randomUUID(),data});
  check(revocation.status===200,'Journal revocation is persisted');
  const after = await b.request(`/api/people/${a.ownerId}/twin`,'POST',{question:'最近有什么想法？'});
  check(after.status===200 && !after.body.text.includes('TWIN_NOTE_SENTINEL') && after.body.revision===2,'The next twin answer honors revocation');
  const partner = blankCloudProfile(); partner.nickname = '推荐验证者'; partner.published = true;
  partner.portrait.fields.city = { values: ['上海'], custom: '', scope: 'public' };
  partner.portrait.interests = [{ id: 'test-run', path: ['运动','跑步','越野跑'], experience: '正在入门', scope: 'public' }];
  check((await b.request('/api/profile','PUT',{expectedOwnerId:b.ownerId,expectedRevision:0,mutationId:crypto.randomUUID(),data:partner})).status===200,'A second real profile is available for recommendations');
  const recommendation = await a.request('/api/recommendations','POST',{expectedOwnerId:a.ownerId});
  check(recommendation.status===200 && recommendation.body.mode==='model' && recommendation.body.items.length<=20 && recommendation.body.items.some(item=>item.person.id===b.ownerId),'Actual model recommends real public profiles with a maximum of 20');
  const dismissPayload={expectedOwnerId:a.ownerId,expectedRevision:recommendation.body.preferencesRevision,candidateId:b.ownerId,mutationId:crypto.randomUUID()};
  const dismissed=await a.request('/api/recommendations/preferences','POST',dismissPayload);
  check(dismissed.status===200 && dismissed.body.excludedIds.includes(b.ownerId),'Not interested is persisted per identity');
  check((await a.request('/api/recommendations/preferences','POST',dismissPayload)).body.revision===dismissed.body.revision,'Dismiss retry does not duplicate or advance the saved preference');
  const refreshed=await a.request('/api/recommendations','POST',{expectedOwnerId:a.ownerId});
  check(refreshed.status===200 && !refreshed.body.items.some(item=>item.person.id===b.ownerId) && refreshed.body.items.length<=20,'Refreshing excludes dismissed profiles and refills only with available real users');
  const prefRow=await admin.from('profile_drafts').select('items').eq('owner_id',a.ownerId).eq('prompt_version','curious-recommendation-preferences-v1').single();
  check(!prefRow.error && prefRow.data.items[0].excludedIds.includes(b.ownerId),'Independent database read confirms saved disinterest');
  const chat=await a.request('/api/interviews','POST',{requestId:crypto.randomUUID()});
  check(chat.status===200 || chat.status===201,'A guided conversation is created without a user-entered title');
  const prompt=chat.body.prompt;
  const answerPayload={requestId:crypto.randomUUID(),expectedVersion:chat.body.session.version,guided:{promptId:prompt.id,selected:[prompt.options[0]],note:'上周第一次越野跑，最喜欢沿途看看植物，想找朋友慢慢跑。',skipped:false,modelConsent:true}};
  const answered=await a.request(`/api/interviews/${chat.body.session.id}/answers`,'POST',answerPayload);
  check(answered.status===200 && answered.body.turns.at(-1).guided.modelOutcome==='model' && answered.body.prompt.source==='model','Actual model turns a short free-text answer into the next guided question');
  const reread=await a.request(`/api/interviews/${chat.body.session.id}`);
  check(JSON.stringify(reread.body.prompt)===JSON.stringify(answered.body.prompt),'Generated question survives a fresh database read');
  const replay=await a.request(`/api/interviews/${chat.body.session.id}/answers`,'POST',answerPayload);
  check(replay.status===200 && replay.body.session.version===answered.body.session.version && JSON.stringify(replay.body.prompt)===JSON.stringify(answered.body.prompt),'Answer retry reuses the same saved model question');
  data.journal = []; data.published=false;
  const removal = await a.request('/api/profile','PUT',{...payload,expectedRevision:2,mutationId:crypto.randomUUID(),data});
  check(removal.status===200 && (await a.request('/api/profile')).body.data.journal.length===0,'Deleted notes stay deleted on reload');
  check((await guest.request(`/api/people/${a.ownerId}`)).status===404 && (await b.request(`/api/people/${a.ownerId}/twin`,'POST',{question:'介绍一下'})).status===404,'Withdrawing all authorization closes public access');
  console.log(JSON.stringify({ passed: passes.length, cleanup: 'temporary accounts removed in finally' }));
} catch (error) { console.error('CHECK FAILED', String(error)); throw error; }
finally {
  for (const id of users) {
    let error;
    for (let attempt = 0; attempt < 3; attempt++) { ({ error } = await admin.auth.admin.deleteUser(id)); if (!error || error.status === 404) break; }
    if (error && error.status !== 404) throw new Error(`Test account cleanup failed: ${id}; ${error.code ?? error.status}`);
  }
  console.log('Temporary test identities and cascading records deleted.');
}
