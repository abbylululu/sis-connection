-- Synthetic fixture users only. All changes are rolled back.
begin;
create function pg_temp.check_it(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %', label; end if; end;
$$;
select set_config('sis_test.a', gen_random_uuid()::text, true);
select set_config('sis_test.b', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('sis_test.a')::uuid), (current_setting('sis_test.b')::uuid);
select set_config('request.jwt.claim.sub', current_setting('sis_test.a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.a'), 'role', 'authenticated')::text, true);

do $$
declare
  owner_a uuid := current_setting('sis_test.a')::uuid;
  owner_b uuid := current_setting('sis_test.b')::uuid;
  detail jsonb; original jsonb; j jsonb; j2 jsonb;
  sid uuid; rid uuid := gen_random_uuid(); aid uuid := gen_random_uuid(); version_no bigint;
begin
  detail := public.create_interview(rid, 'Synthetic AI interview');
  sid := (detail->'session'->>'id')::uuid;
  perform set_config('sis_test.session', sid::text, true);
  detail := public.append_interview_answer(sid, aid, 0, repeat('原',8000));
  original := detail;
  perform pg_temp.check_it(detail->'followup'->>'status' = 'pending', 'answer and pending job saved atomically');
  perform pg_temp.check_it(detail->'turns'->0->>'next_question' is null, 'no invented fixed followup');
  perform pg_temp.check_it(public.append_interview_answer(sid, aid, 0, repeat('原',8000)) = detail, 'answer retry idempotent');
  perform pg_temp.check_it((select count(*)=1 from public.ai_jobs where session_id=sid), 'one job per answer');
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), 1, 'No question yet');
    raise exception 'FAIL: answer before followup accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.claim_interview_followup(owner_b, sid, 1, 'deepseek-flash');
    raise exception 'FAIL: other owner claimed';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.claim_interview_followup(owner_a, sid, 0, 'deepseek-flash');
    raise exception 'FAIL: stale claim accepted';
  exception when sqlstate 'PT409' then null; end;
  j := public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash');
  perform pg_temp.check_it((j->>'attempts')::integer = 1, 'first lease acquired');
  perform pg_temp.check_it(public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash') is null, 'duplicate claim does not call model');
  perform pg_temp.check_it(not public.settle_interview_followup((j->>'id')::uuid, gen_random_uuid(), 'Forged', null), 'incorrect lease rejected');
  perform pg_temp.check_it(public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, null, 'AI_TIMEOUT'), 'failure persisted');
  detail := public.read_interview(sid);
  perform pg_temp.check_it(detail->'turns' = original->'turns', 'model failure never loses answer');
  perform pg_temp.check_it(detail->'followup'->>'errorCode' = 'AI_TIMEOUT', 'safe error restored');
  j2 := public.claim_interview_followup(owner_a, sid, 1, 'changed-model-ignored');
  perform pg_temp.check_it(j2->>'model_id' = 'deepseek-flash', 'retry retains original model');
  perform pg_temp.check_it(j2->'input_snapshot' = j->'input_snapshot', 'retry retains immutable working memory');
  perform pg_temp.check_it(not public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, 'Late', null), 'old lease cannot overwrite retry');
  perform pg_temp.check_it(public.settle_interview_followup((j2->>'id')::uuid, (j2->>'lease_token')::uuid, '你最记得哪个细节？', null), 'valid result saved');
  detail := public.read_interview(sid);
  perform pg_temp.check_it(detail->'turns'->0->>'next_question' = '你最记得哪个细节？', 'generated question restored');
  perform pg_temp.check_it((detail->'session'->>'version')::integer = 2, 'question increments session version');
  perform pg_temp.check_it(public.append_interview_answer(sid, aid, 0, repeat('原',8000)) = detail, 'late answer retry safe');
  detail := public.append_interview_answer(sid, gen_random_uuid(), 2, '第二条原始回答');
  j := public.claim_interview_followup(owner_a, sid, 3, 'deepseek-flash');
  perform pg_temp.check_it((j->'input_snapshot'->'turns'->0->>'answerTruncated')::boolean, 'older long answer explicitly truncated');
  perform pg_temp.check_it(char_length(j->'input_snapshot'->'turns'->0->>'answer')=2000, 'older context bounded');
  perform pg_temp.check_it(j->'input_snapshot'->'turns'->1->>'answer' = '第二条原始回答', 'latest answer complete');
  detail := public.complete_interview(sid, 3);
  perform pg_temp.check_it(detail->'followup'->>'status' = 'cancelled', 'completion cancels running followup');
  perform pg_temp.check_it(not public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, 'Late after finish', null), 'completed session rejects late result');

  -- A terminated request leaves a recoverable expiring lease.
  detail := public.create_interview(gen_random_uuid(), 'Synthetic expired lease');
  sid := (detail->'session'->>'id')::uuid;
  detail := public.append_interview_answer(sid, gen_random_uuid(), 0, '恢复测试');
  j := public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash');
  update public.ai_jobs set lease_expires_at = now() - interval '1 second' where id=(j->>'id')::uuid;
  j2 := public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash');
  perform pg_temp.check_it(j2->>'lease_token' <> j->>'lease_token', 'expired lease replaced');
  perform pg_temp.check_it(not public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, 'Stale', null), 'expired worker rejected');
  perform public.settle_interview_followup((j2->>'id')::uuid, (j2->>'lease_token')::uuid, null, 'AI_UNAVAILABLE');
  j := public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash');
  update public.ai_jobs set lease_expires_at = now() - interval '1 second' where id=(j->>'id')::uuid;
  detail := public.read_interview(sid);
  perform pg_temp.check_it(detail->'followup'->>'status' = 'failed', 'last expired attempt does not poll forever');
  perform pg_temp.check_it(not (detail->'followup'->>'retryable')::boolean, 'last expired attempt respects retry cap');
  update public.ai_jobs set lease_expires_at = now() + interval '60 seconds' where id=(j->>'id')::uuid;
  perform public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, null, 'AI_INVALID_OUTPUT');
  perform pg_temp.check_it(public.claim_interview_followup(owner_a, sid, 1, 'deepseek-flash') is null, 'three attempts cap enforced');
  perform pg_temp.check_it(jsonb_array_length(public.read_interview(sid)->'turns')=1, 'retry cap preserves answer');

  detail := public.create_interview(gen_random_uuid(), 'Synthetic twelve rounds');
  sid := (detail->'session'->>'id')::uuid;
  for n in 1..12 loop
    version_no := (detail->'session'->>'version')::bigint;
    detail := public.append_interview_answer(sid, gen_random_uuid(), version_no, '第' || n || '条回答');
    if n < 12 then
      j := public.claim_interview_followup(owner_a, sid, (detail->'session'->>'version')::bigint, 'deepseek-flash');
      perform pg_temp.check_it(jsonb_array_length(j->'input_snapshot'->'turns') <= 6, 'working memory has at most six turns');
      perform public.settle_interview_followup((j->>'id')::uuid, (j->>'lease_token')::uuid, '追问' || n || '？', null);
      detail := public.read_interview(sid);
    end if;
  end loop;
  perform pg_temp.check_it(jsonb_array_length(detail->'turns')=12, 'all twelve original answers retained');
  perform pg_temp.check_it((select count(*)=11 from public.ai_jobs where session_id=sid), 'no extra model call at round cap');
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), (detail->'session'->>'version')::bigint, 'extra');
    raise exception 'FAIL: round limit bypassed';
  exception when sqlstate 'PT409' then null; end;
end;
$$;

set local role authenticated;
do $$
begin
  perform pg_temp.check_it(not has_function_privilege(current_user,'public.claim_interview_followup(uuid,uuid,bigint,text)','EXECUTE'), 'browser cannot claim privileged job');
  perform pg_temp.check_it(not has_function_privilege(current_user,'public.settle_interview_followup(uuid,uuid,text,text)','EXECUTE'), 'browser cannot forge AI results');
  begin
    perform public.settle_interview_followup(gen_random_uuid(),gen_random_uuid(),'Forged question',null);
    raise exception 'FAIL: browser forged AI result';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub', current_setting('sis_test.b'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.b'), 'role', 'authenticated')::text, true);
select pg_temp.check_it(public.read_interview(current_setting('sis_test.session')::uuid) is null, 'B cannot read A answers or job');
select pg_temp.check_it((select count(*)=0 from public.ai_jobs where session_id=current_setting('sis_test.session')::uuid), 'B cannot read A working memory');
reset role;
set local role anon;
select pg_temp.check_it(not has_function_privilege(current_user,'public.claim_interview_followup(uuid,uuid,bigint,text)','EXECUTE'), 'unsigned claim denied');
reset role;
select 'PASS: answer durability, immutable bounded working memory, retry leases, stale result rejection, round limits and AI write isolation' as result;
rollback;
