-- Run after step 2. Synthetic identities and all test data are rolled back.
begin;
create function pg_temp.check_it(ok boolean, label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %', label; end if; end;
$$;
select set_config('sis_test.a', gen_random_uuid()::text, true);
select set_config('sis_test.b', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('sis_test.a')::uuid), (current_setting('sis_test.b')::uuid);
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('sis_test.a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.a'), 'role', 'authenticated')::text, true);

do $$
declare
  created jsonb;
  saved jsonb;
  sid uuid;
  request_id uuid := gen_random_uuid();
  answer_id uuid := gen_random_uuid();
begin
  created := public.create_interview(request_id, 'Synthetic interview A');
  sid := (created->'session'->>'id')::uuid;
  perform set_config('sis_test.session_a', sid::text, true);
  perform pg_temp.check_it(created->'session'->>'owner_id' = current_setting('sis_test.a'), 'owner derives from auth');
  perform pg_temp.check_it(jsonb_array_length(created->'turns') = 0, 'new session empty');
  perform pg_temp.check_it(public.create_interview(request_id, 'Synthetic interview A') = created, 'create retry idempotent');
  begin
    perform public.create_interview(request_id, 'Changed title');
    raise exception 'FAIL: request reused with different title';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.complete_interview(sid, 0);
    raise exception 'FAIL: empty interview completed';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.append_interview_answer(sid, answer_id, 0, '   ');
    raise exception 'FAIL: blank answer accepted';
  exception when sqlstate '22023' then null; end;
  saved := public.append_interview_answer(sid, answer_id, 0, 'Synthetic answer one');
  perform pg_temp.check_it(jsonb_array_length(saved->'turns') = 1, 'first answer saved');
  perform pg_temp.check_it(saved->'turns'->0->>'question' = created->'session'->>'initial_question', 'question stored with answer');
  perform pg_temp.check_it(public.read_interview(sid) = saved, 'read restores saved state');
  perform pg_temp.check_it(public.append_interview_answer(sid, answer_id, 0, 'Synthetic answer one') = saved, 'retry does not duplicate turn');
  begin
    perform public.append_interview_answer(sid, answer_id, 0, 'Different payload');
    raise exception 'FAIL: request reused with changed answer';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), 0, 'Stale answer');
    raise exception 'FAIL: stale version overwrote interview';
  exception when sqlstate 'PT409' then null; end;
  saved := public.append_interview_answer(sid, gen_random_uuid(), 1, 'Synthetic answer two');
  saved := public.append_interview_answer(sid, gen_random_uuid(), 2, 'Synthetic answer three');
  perform pg_temp.check_it(jsonb_array_length(saved->'turns') = 3, 'three ordered turns saved');
  perform pg_temp.check_it(saved->'turns'->2->>'next_question' is null, 'fixed prompts exhausted');
  perform pg_temp.check_it((saved->'turns'->2->>'turn_no')::integer = 3, 'ordered turn numbering');
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), 3, 'Extra answer');
    raise exception 'FAIL: answer without question accepted';
  exception when sqlstate 'PT409' then null; end;
  begin
    perform public.complete_interview(sid, 2);
    raise exception 'FAIL: stale completion accepted';
  exception when sqlstate 'PT409' then null; end;
  saved := public.complete_interview(sid, 3);
  perform pg_temp.check_it(saved->'session'->>'status' = 'completed', 'completion persisted');
  perform pg_temp.check_it(saved->'session'->>'completed_at' is not null, 'completion timestamp saved');
  perform pg_temp.check_it(public.complete_interview(sid, 3) = saved, 'completion retry idempotent');
  perform pg_temp.check_it(jsonb_array_length(public.append_interview_answer(sid, answer_id, 0, 'Synthetic answer one')->'turns') = 3, 'late duplicate after completion safe');
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), 4, 'After completion');
    raise exception 'FAIL: completed session edited';
  exception when sqlstate 'PT409' then null; end;
  created := public.create_interview(gen_random_uuid(), 'Synthetic second interview A');
  perform pg_temp.check_it(created->'session'->>'id' <> sid::text, 'multiple independent sessions');
  perform pg_temp.check_it(jsonb_array_length(created->'turns') = 0, 'new session does not copy old turns');
  saved := public.append_interview_answer((created->'session'->>'id')::uuid, gen_random_uuid(), 0, 'One answer');
  saved := public.complete_interview((created->'session'->>'id')::uuid, 1);
  perform pg_temp.check_it(saved->'session'->>'status' = 'completed', 'early completion after one answer');
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('sis_test.b'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.b'), 'role', 'authenticated')::text, true);
do $$
declare sid uuid := current_setting('sis_test.session_a')::uuid; own jsonb;
begin
  perform pg_temp.check_it(public.read_interview(sid) is null, 'other owner detail hidden');
  perform pg_temp.check_it((select count(*) = 0 from public.interview_sessions where id = sid), 'other owner list hidden');
  perform pg_temp.check_it((select count(*) = 0 from public.interview_turns where session_id = sid), 'other owner turns hidden');
  begin
    perform public.append_interview_answer(sid, gen_random_uuid(), 4, 'Forged owner');
    raise exception 'FAIL: other owner appended';
  exception when sqlstate 'PT404' then null; end;
  begin
    perform public.complete_interview(sid, 4);
    raise exception 'FAIL: other owner completed';
  exception when sqlstate 'PT404' then null; end;
  own := public.create_interview(gen_random_uuid(), 'Synthetic interview B');
  perform pg_temp.check_it(own->'session'->>'owner_id' = current_setting('sis_test.b'), 'B owns new interview');
  begin
    update public.interview_sessions set status = 'completed' where id = (own->'session'->>'id')::uuid;
    raise exception 'FAIL: direct update accepted';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  begin
    perform public.create_interview(gen_random_uuid(), 'Unsigned');
    raise exception 'FAIL: unsigned create accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.read_interview(current_setting('sis_test.session_a')::uuid);
    raise exception 'FAIL: unsigned read accepted';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
select 'PASS: persistence, multi-session recovery, idempotency, version conflicts, completion and cross-user isolation' as result;
rollback;
