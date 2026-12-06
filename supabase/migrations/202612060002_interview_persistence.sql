-- Step 2: atomic, owner-scoped interview persistence. Run after step 1.
begin;

alter table public.interview_sessions add column client_request_id uuid;
create unique index interview_sessions_owner_request
  on public.interview_sessions(owner_id, client_request_id);

create function public.read_interview(p_session_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'session', to_jsonb(s),
    'turns', coalesce((select jsonb_agg(to_jsonb(t) order by t.turn_no)
      from public.interview_turns t where t.session_id = s.id and t.owner_id = auth.uid()), '[]'::jsonb)
  ) from public.interview_sessions s where s.id = p_session_id and s.owner_id = auth.uid();
$$;

create function public.create_interview(p_request_id uuid, p_title text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  current_owner uuid := auth.uid();
  s public.interview_sessions;
begin
  if current_owner is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_request_id is null or p_title is null or char_length(btrim(p_title)) not between 1 and 120 then
    raise exception 'Invalid input' using errcode = '22023';
  end if;
  insert into public.interview_sessions(owner_id, title, initial_question, client_request_id)
    values (current_owner, btrim(p_title), '最近有什么事情让你投入其中？可以讲一个具体的经历吗？', p_request_id)
    on conflict (owner_id, client_request_id) do nothing;
  select * into s from public.interview_sessions where owner_id = current_owner and client_request_id = p_request_id;
  if s.title <> btrim(p_title) then raise exception 'Request ID reused' using errcode = 'PT409'; end if;
  return public.read_interview(s.id);
end;
$$;

create function public.append_interview_answer(p_session_id uuid, p_request_id uuid, p_expected_version bigint, p_answer text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  current_owner uuid := auth.uid();
  s public.interview_sessions;
  previous public.interview_turns;
  duplicate public.interview_turns;
  question_text text;
  following_question text;
  next_turn integer;
begin
  if current_owner is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_request_id is null or p_expected_version is null or p_answer is null
    or char_length(btrim(p_answer)) not between 1 and 8000 then
    raise exception 'Invalid input' using errcode = '22023';
  end if;
  select * into s from public.interview_sessions where id = p_session_id and owner_id = current_owner for update;
  if not found then raise exception 'Interview not found' using errcode = 'PT404'; end if;
  select * into duplicate from public.interview_turns where session_id = s.id and client_request_id = p_request_id;
  if found then
    if duplicate.answer <> btrim(p_answer) then raise exception 'Request ID reused' using errcode = 'PT409'; end if;
    return public.read_interview(s.id);
  end if;
  if s.status <> 'active' or s.version <> p_expected_version then
    raise exception 'Interview changed' using errcode = 'PT409';
  end if;
  select * into previous from public.interview_turns where session_id = s.id order by turn_no desc limit 1;
  if found then
    question_text := previous.next_question;
    next_turn := previous.turn_no + 1;
  else
    question_text := s.initial_question;
    next_turn := 1;
  end if;
  if question_text is null then raise exception 'No unanswered question' using errcode = 'PT409'; end if;
  following_question := case next_turn
    when 1 then '在与别人相处或合作时，你最看重什么？有没有一个让你印象深刻的例子？'
    when 2 then '接下来你想尝试或改变什么？你希望遇到怎样的人一起探索？'
    else null end;
  insert into public.interview_turns(owner_id, session_id, turn_no, question, answer, next_question, client_request_id)
    values (current_owner, s.id, next_turn, question_text, btrim(p_answer), following_question, p_request_id);
  update public.interview_sessions set version = version + 1, updated_at = clock_timestamp() where id = s.id;
  return public.read_interview(s.id);
end;
$$;

create function public.complete_interview(p_session_id uuid, p_expected_version bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  s public.interview_sessions;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into s from public.interview_sessions where id = p_session_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Interview not found' using errcode = 'PT404'; end if;
  if s.status = 'completed' then return public.read_interview(s.id); end if;
  if p_expected_version is null or s.version <> p_expected_version then
    raise exception 'Interview changed' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.interview_turns where session_id = s.id) then
    raise exception 'Answer required' using errcode = '22023';
  end if;
  update public.interview_sessions set status = 'completed', completed_at = clock_timestamp(),
    updated_at = clock_timestamp(), version = version + 1 where id = s.id;
  return public.read_interview(s.id);
end;
$$;

revoke all on function public.read_interview(uuid), public.create_interview(uuid, text),
  public.append_interview_answer(uuid, uuid, bigint, text), public.complete_interview(uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.read_interview(uuid), public.create_interview(uuid, text),
  public.append_interview_answer(uuid, uuid, bigint, text), public.complete_interview(uuid, bigint)
  to authenticated;

commit;
