-- Run in SQL Editor after the step-1 migration. All fixtures are rolled back.
begin;

create function pg_temp.assert_true(condition boolean, message text)
returns void language plpgsql as $$
begin
  if condition is distinct from true then raise exception 'FAIL: %', message; end if;
end;
$$;

select set_config('sis_test.owner_a', gen_random_uuid()::text, true);
select set_config('sis_test.owner_b', gen_random_uuid()::text, true);
insert into auth.users(id)
  values (current_setting('sis_test.owner_a')::uuid), (current_setting('sis_test.owner_b')::uuid);

insert into public.interview_sessions(owner_id, initial_question)
  values (current_setting('sis_test.owner_a')::uuid, 'Test question A'),
         (current_setting('sis_test.owner_b')::uuid, 'Test question B');
insert into public.interview_turns(owner_id, session_id, turn_no, question, answer, client_request_id)
  select owner_id, id, 1, initial_question, 'Synthetic test answer', gen_random_uuid()
  from public.interview_sessions
  where owner_id in (current_setting('sis_test.owner_a')::uuid, current_setting('sis_test.owner_b')::uuid);
insert into public.profile_drafts(owner_id, status, memory_version, memory_snapshot, items, prompt_version)
  values (current_setting('sis_test.owner_a')::uuid, 'ready', 0, '[]', '[]', 'test'),
         (current_setting('sis_test.owner_b')::uuid, 'ready', 0, '[]', '[]', 'test');
insert into public.profile_snapshots(owner_id, source_draft_id, source_draft_revision, version, items, approval_request_id)
  select owner_id, id, 0, 1, '[{"text":"Synthetic approved claim"}]', gen_random_uuid()
  from public.profile_drafts
  where owner_id in (current_setting('sis_test.owner_a')::uuid, current_setting('sis_test.owner_b')::uuid);
insert into public.ai_jobs(owner_id, operation, session_id, client_request_id, input_version)
  select owner_id, 'interview_followup', id, gen_random_uuid(), 0 from public.interview_sessions
  where owner_id in (current_setting('sis_test.owner_a')::uuid, current_setting('sis_test.owner_b')::uuid);

-- Composite FKs also reject cross-owner parents when invoked by a privileged writer.
do $$
declare a uuid := current_setting('sis_test.owner_a')::uuid;
        b uuid := current_setting('sis_test.owner_b')::uuid;
begin
  begin
    insert into public.interview_turns(owner_id, session_id, turn_no, question, answer, client_request_id)
      select b, id, 2, 'q', 'a', gen_random_uuid() from public.interview_sessions where owner_id = a;
    raise exception 'FAIL: cross-owner turn parent accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.profile_snapshots(owner_id, source_draft_id, source_draft_revision, version, items, approval_request_id, status)
      select b, id, 0, 2, '[{}]', gen_random_uuid(), 'replaced' from public.profile_drafts where owner_id = a;
    raise exception 'FAIL: cross-owner draft parent accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.profile_snapshots(owner_id, source_draft_id, source_draft_revision, version, items, approval_request_id)
      select a, id, 0, 2, '[{}]', gen_random_uuid() from public.profile_drafts where owner_id = a;
    raise exception 'FAIL: two active snapshots accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.interview_turns(owner_id, session_id, turn_no, question, answer, client_request_id)
      select owner_id, session_id, 2, 'q', 'a', client_request_id
      from public.interview_turns where owner_id = a;
    raise exception 'FAIL: duplicate request accepted';
  exception when unique_violation then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('sis_test.owner_a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.owner_a'), 'role', 'authenticated')::text, true);
select pg_temp.assert_true((select count(*) = 1 from public.initialize_user_memory()), 'initialize A');
select pg_temp.assert_true((select count(*) = 1 from public.initialize_user_memory()), 'repeat initialization A');

select set_config('request.jwt.claim.sub', current_setting('sis_test.owner_b'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.owner_b'), 'role', 'authenticated')::text, true);
select pg_temp.assert_true((select count(*) = 1 from public.initialize_user_memory()), 'initialize B');

do $$
declare table_name text; visible_rows bigint; other_rows bigint;
begin
  foreach table_name in array array['interview_sessions','interview_turns','user_memory_state','profile_drafts','profile_snapshots','ai_jobs'] loop
    execute format('select count(*) from public.%I where owner_id = $1', table_name)
      into visible_rows using current_setting('sis_test.owner_b')::uuid;
    perform pg_temp.assert_true(visible_rows = 1, table_name || ': own row readable');
    execute format('select count(*) from public.%I where owner_id = $1', table_name)
      into other_rows using current_setting('sis_test.owner_a')::uuid;
    perform pg_temp.assert_true(other_rows = 0, table_name || ': other owner invisible');
    perform pg_temp.assert_true(not has_table_privilege(current_user, 'public.' || table_name, 'INSERT'), table_name || ': no direct insert');
    perform pg_temp.assert_true(not has_table_privilege(current_user, 'public.' || table_name, 'UPDATE'), table_name || ': no direct update');
    perform pg_temp.assert_true(not has_table_privilege(current_user, 'public.' || table_name, 'DELETE'), table_name || ': no direct delete');
  end loop;
  begin
    update public.user_memory_state set owner_id = current_setting('sis_test.owner_a')::uuid
      where owner_id = current_setting('sis_test.owner_b')::uuid;
    raise exception 'FAIL: ownership reassignment accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- Verify the other direction as well.
select set_config('request.jwt.claim.sub', current_setting('sis_test.owner_a'), true);
select set_config('request.jwt.claims', json_build_object('sub', current_setting('sis_test.owner_a'), 'role', 'authenticated')::text, true);
select pg_temp.assert_true((select count(*) = 0 from public.user_memory_state where owner_id = current_setting('sis_test.owner_b')::uuid), 'A cannot see B');

reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare table_name text;
begin
  foreach table_name in array array['interview_sessions','interview_turns','user_memory_state','profile_drafts','profile_snapshots','ai_jobs'] loop
    perform pg_temp.assert_true(not has_table_privilege(current_user, 'public.' || table_name, 'SELECT'), table_name || ': unsigned read denied');
  end loop;
  begin
    perform public.initialize_user_memory();
    raise exception 'FAIL: unsigned initialization accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

select pg_temp.assert_true(
  (select count(*) = 6 from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('interview_sessions','interview_turns','user_memory_state','profile_drafts','profile_snapshots','ai_jobs')
   and c.relrowsecurity), 'RLS enabled on all six tables'
);
select 'PASS: six-table ownership isolation, restricted writes, parent ownership, idempotency and active-snapshot uniqueness' as result;
rollback;
