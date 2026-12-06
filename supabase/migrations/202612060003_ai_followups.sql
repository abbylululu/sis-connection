-- Step 3. Answers are durable before generation; only the server settles AI jobs.
begin;
alter table public.ai_jobs add column model_id text;
alter table public.ai_jobs add column prompt_version text;
create index ai_jobs_followup_session on public.ai_jobs(session_id, input_version desc)
  where operation = 'interview_followup';

create or replace function public.read_interview(p_session_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('session', to_jsonb(s),
    'turns', coalesce((select jsonb_agg(to_jsonb(t) order by t.turn_no) from public.interview_turns t
      where t.session_id = s.id and t.owner_id = auth.uid()), '[]'::jsonb),
    'followup', (select jsonb_build_object('id', j.id,
      'status', case when j.status = 'running' and j.lease_expires_at < now() then 'failed' else j.status end,
      'attempts', j.attempts,
      'errorCode', case when j.status = 'running' and j.lease_expires_at < now() then 'AI_TIMEOUT' else j.error_code end,
      'retryable', s.status = 'active' and j.attempts < 3 and
        (j.status in ('pending','failed') or (j.status = 'running' and j.lease_expires_at < now())))
      from public.ai_jobs j where j.session_id = s.id and j.owner_id = auth.uid()
        and j.operation = 'interview_followup' order by j.input_version desc limit 1))
    from public.interview_sessions s where s.id = p_session_id and s.owner_id = auth.uid();
$$;

create or replace function public.append_interview_answer(p_session_id uuid, p_request_id uuid, p_expected_version bigint, p_answer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_owner uuid := auth.uid(); s public.interview_sessions;
  previous public.interview_turns; duplicate public.interview_turns;
  question_text text; next_turn integer; history jsonb;
begin
  if current_owner is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_request_id is null or p_expected_version is null or p_answer is null
    or char_length(btrim(p_answer, E' \t\r\n')) not between 1 and 8000 then
    raise exception 'Invalid input' using errcode = '22023'; end if;
  select * into s from public.interview_sessions where id = p_session_id and owner_id = current_owner for update;
  if not found then raise exception 'Interview not found' using errcode = 'PT404'; end if;
  select * into duplicate from public.interview_turns where session_id = s.id and client_request_id = p_request_id;
  if found then
    if duplicate.answer <> btrim(p_answer, E' \t\r\n') then raise exception 'Request ID reused' using errcode = 'PT409'; end if;
    return public.read_interview(s.id);
  end if;
  if s.status <> 'active' or s.version <> p_expected_version then raise exception 'Interview changed' using errcode = 'PT409'; end if;
  select * into previous from public.interview_turns where session_id = s.id order by turn_no desc limit 1;
  if found then question_text := previous.next_question; next_turn := previous.turn_no + 1;
  else question_text := s.initial_question; next_turn := 1; end if;
  if question_text is null or next_turn > 12 then raise exception 'No unanswered question' using errcode = 'PT409'; end if;
  insert into public.interview_turns(owner_id, session_id, turn_no, question, answer, client_request_id)
    values (current_owner, s.id, next_turn, question_text, btrim(p_answer, E' \t\r\n'), p_request_id);
  update public.interview_sessions set version = version + 1, updated_at = clock_timestamp() where id = s.id;
  if next_turn < 12 then
    select jsonb_agg(jsonb_build_object('turnNo', t.turn_no, 'question', t.question,
      'answer', left(t.answer, case when t.turn_no = next_turn then 8000 else 2000 end),
      'answerTruncated', char_length(t.answer) > case when t.turn_no = next_turn then 8000 else 2000 end)
      order by t.turn_no) into history from
      (select * from public.interview_turns where session_id = s.id and owner_id = current_owner order by turn_no desc limit 6) t;
    insert into public.ai_jobs(owner_id, operation, session_id, client_request_id, input_version, input_snapshot, prompt_version)
      values (current_owner, 'interview_followup', s.id, p_request_id, s.version + 1,
        jsonb_build_object('title', s.title, 'turns', history), 'interview-followup-v1');
  end if;
  return public.read_interview(s.id);
end;
$$;

create function public.claim_interview_followup(p_owner_id uuid, p_session_id uuid, p_expected_version bigint, p_model_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.interview_sessions; j public.ai_jobs; recent_attempts bigint;
begin
  select * into s from public.interview_sessions where id = p_session_id and owner_id = p_owner_id for update;
  if not found then raise exception 'Interview not found' using errcode = 'PT404'; end if;
  if s.status <> 'active' or s.version <> p_expected_version then raise exception 'Interview changed' using errcode = 'PT409'; end if;
  select * into j from public.ai_jobs where session_id = s.id and owner_id = p_owner_id
    and operation = 'interview_followup' and input_version = s.version for update;
  if not found then return null; end if;
  if j.status in ('succeeded','cancelled') or j.attempts >= 3
    or (j.status = 'running' and j.lease_expires_at >= now()) then return null; end if;
  if p_model_id is null or char_length(p_model_id) not between 1 and 120 then raise exception 'Invalid model' using errcode = '22023'; end if;
  -- Serialize hourly generation limits across this owner's sessions.
  perform pg_advisory_xact_lock(hashtextextended(p_owner_id::text, 3));
  select coalesce(sum(attempts),0) into recent_attempts from public.ai_jobs where owner_id = p_owner_id
    and operation = 'interview_followup' and updated_at > now() - interval '1 hour';
  if recent_attempts >= 30 then
    update public.ai_jobs set status = 'failed', error_code = 'AI_RATE_LIMITED', updated_at = clock_timestamp() where id = j.id;
    return null;
  end if;
  update public.ai_jobs set status = 'running', attempts = attempts + 1, error_code = null,
    model_id = coalesce(model_id, p_model_id), lease_token = gen_random_uuid(),
    lease_expires_at = clock_timestamp() + interval '60 seconds', updated_at = clock_timestamp()
    where id = j.id returning * into j;
  return to_jsonb(j);
end;
$$;

create function public.settle_interview_followup(p_job_id uuid, p_lease_token uuid, p_question text, p_error_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare s public.interview_sessions; j public.ai_jobs; target_session uuid;
begin
  select session_id into target_session from public.ai_jobs where id = p_job_id and operation = 'interview_followup';
  if not found then return false; end if;
  select * into s from public.interview_sessions where id = target_session for update;
  select * into j from public.ai_jobs where id = p_job_id for update;
  if j.status <> 'running' or j.lease_token is distinct from p_lease_token or j.lease_expires_at < now() then return false; end if;
  if s.status <> 'active' or s.version <> j.input_version then
    update public.ai_jobs set status = 'cancelled', lease_token = null, lease_expires_at = null, updated_at = clock_timestamp() where id = j.id;
    return false;
  end if;
  if p_error_code is not null then
    if p_error_code not in ('AI_UNAVAILABLE','AI_TIMEOUT','AI_INVALID_OUTPUT','AI_AUTH_REQUIRED','AI_RATE_LIMITED') then raise exception 'Invalid error code' using errcode = '22023'; end if;
    update public.ai_jobs set status = 'failed', error_code = p_error_code, lease_token = null, lease_expires_at = null,
      updated_at = clock_timestamp() where id = j.id;
    return true;
  end if;
  if p_question is null or char_length(btrim(p_question, E' \t\r\n')) not between 1 and 2000 then raise exception 'Invalid question' using errcode = '22023'; end if;
  update public.interview_turns set next_question = btrim(p_question, E' \t\r\n')
    where session_id = s.id and owner_id = j.owner_id and client_request_id = j.client_request_id and next_question is null;
  if not found then return false; end if;
  update public.interview_sessions set version = version + 1, updated_at = clock_timestamp() where id = s.id;
  update public.ai_jobs set status = 'succeeded', error_code = null, lease_token = null, lease_expires_at = null,
    updated_at = clock_timestamp() where id = j.id;
  return true;
end;
$$;

create or replace function public.complete_interview(p_session_id uuid, p_expected_version bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.interview_sessions;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into s from public.interview_sessions where id = p_session_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Interview not found' using errcode = 'PT404'; end if;
  if s.status = 'completed' then return public.read_interview(s.id); end if;
  if p_expected_version is null or s.version <> p_expected_version then raise exception 'Interview changed' using errcode = 'PT409'; end if;
  if not exists (select 1 from public.interview_turns where session_id = s.id) then raise exception 'Answer required' using errcode = '22023'; end if;
  update public.interview_sessions set status = 'completed', completed_at = clock_timestamp(), updated_at = clock_timestamp(), version = version + 1 where id = s.id;
  update public.ai_jobs set status = 'cancelled', lease_token = null, lease_expires_at = null, updated_at = clock_timestamp()
    where session_id = s.id and operation = 'interview_followup' and status in ('pending','running','failed');
  return public.read_interview(s.id);
end;
$$;

revoke all on function public.claim_interview_followup(uuid, uuid, bigint, text),
  public.settle_interview_followup(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_interview_followup(uuid, uuid, bigint, text),
  public.settle_interview_followup(uuid, uuid, text, text) to service_role;
commit;
