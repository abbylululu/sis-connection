-- Step 1: private business schema. Run once in the configured Supabase project.
-- Existing connection-test data is untouched. Future steps add scoped mutation RPCs.
begin;

create table public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '新的访谈' check (char_length(title) between 1 and 120),
  initial_question text not null check (char_length(initial_question) between 1 and 2000),
  status text not null default 'active' check (status in ('active', 'completed')),
  version bigint not null default 0 check (version >= 0),
  memory_status text not null default 'not_started'
    check (memory_status in ('not_started', 'pending', 'running', 'ready', 'failed')),
  memory_applied_version bigint check (memory_applied_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (owner_id, id),
  check ((status = 'completed') = (completed_at is not null)),
  check ((memory_status = 'ready') = (memory_applied_version is not null)),
  check (status = 'completed' or memory_status = 'not_started')
);
create index interview_sessions_owner_updated on public.interview_sessions(owner_id, updated_at desc, id);

create table public.interview_turns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  turn_no integer not null check (turn_no > 0),
  question text not null check (char_length(btrim(question)) between 1 and 2000),
  answer text not null check (char_length(btrim(answer)) between 1 and 8000),
  next_question text check (char_length(btrim(next_question)) between 1 and 2000),
  client_request_id uuid not null,
  created_at timestamptz not null default now(),
  foreign key (owner_id, session_id) references public.interview_sessions(owner_id, id) on delete cascade,
  unique (session_id, turn_no),
  unique (session_id, client_request_id),
  unique (owner_id, id)
);
create index interview_turns_owner_session on public.interview_turns(owner_id, session_id, turn_no);

create table public.user_memory_state (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null default 0 check (version >= 0),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profile_drafts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'generating' check (status in ('generating', 'ready', 'failed')),
  memory_version bigint not null check (memory_version >= 0),
  memory_snapshot jsonb not null check (jsonb_typeof(memory_snapshot) = 'array'),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  prompt_version text not null,
  model_id text,
  revision bigint not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id)
);
create index profile_drafts_owner_created on public.profile_drafts(owner_id, created_at desc, id);

create table public.profile_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_draft_id uuid not null,
  source_draft_revision bigint not null check (source_draft_revision >= 0),
  version bigint not null check (version > 0),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  status text not null default 'active' check (status in ('active', 'replaced', 'revoked')),
  approval_request_id uuid not null,
  approved_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (owner_id, source_draft_id) references public.profile_drafts(owner_id, id),
  unique (owner_id, version),
  unique (owner_id, approval_request_id),
  unique (owner_id, id),
  check ((status = 'revoked') = (revoked_at is not null))
);
create unique index profile_snapshots_one_active_per_owner
  on public.profile_snapshots(owner_id) where status = 'active';

create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  operation text not null check (operation in ('interview_followup', 'memory_consolidation', 'profile_generation')),
  session_id uuid,
  draft_id uuid,
  client_request_id uuid not null,
  input_version bigint not null check (input_version >= 0),
  input_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(input_snapshot) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'failed', 'cancelled')),
  attempts integer not null default 0 check (attempts >= 0),
  lease_token uuid,
  lease_expires_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, session_id) references public.interview_sessions(owner_id, id) on delete cascade,
  foreign key (owner_id, draft_id) references public.profile_drafts(owner_id, id) on delete cascade,
  unique (owner_id, operation, client_request_id),
  check (
    (operation in ('interview_followup', 'memory_consolidation') and session_id is not null and draft_id is null)
    or (operation = 'profile_generation' and draft_id is not null and session_id is null)
  ),
  check (status <> 'running' or (lease_token is not null and lease_expires_at is not null))
);
create index ai_jobs_owner_status on public.ai_jobs(owner_id, status, created_at);

-- Only owned rows can be read. Writes remain behind narrowly scoped RPCs.
-- Supabase anonymous sign-ins have the authenticated DB role, not the anon role.
alter table public.interview_sessions enable row level security;
alter table public.interview_turns enable row level security;
alter table public.user_memory_state enable row level security;
alter table public.profile_drafts enable row level security;
alter table public.profile_snapshots enable row level security;
alter table public.ai_jobs enable row level security;

revoke all on table public.interview_sessions, public.interview_turns,
  public.user_memory_state, public.profile_drafts, public.profile_snapshots, public.ai_jobs
  from public, anon, authenticated;
grant select on table public.interview_sessions, public.interview_turns,
  public.user_memory_state, public.profile_drafts, public.profile_snapshots, public.ai_jobs
  to authenticated;
grant all on table public.interview_sessions, public.interview_turns,
  public.user_memory_state, public.profile_drafts, public.profile_snapshots, public.ai_jobs
  to service_role;

create policy own_sessions_read on public.interview_sessions for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy own_turns_read on public.interview_turns for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy own_memory_read on public.user_memory_state for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy own_drafts_read on public.profile_drafts for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy own_snapshots_read on public.profile_snapshots for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy own_jobs_read on public.ai_jobs for select to authenticated
  using ((select auth.uid()) = owner_id);

-- No owner argument: the verified JWT determines ownership, even with a forged body.
create function public.initialize_user_memory()
returns setof public.user_memory_state
language plpgsql security definer set search_path = ''
as $$
declare
  current_owner uuid := (select auth.uid());
begin
  if current_owner is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.user_memory_state(owner_id) values (current_owner)
    on conflict (owner_id) do nothing;
  return query select * from public.user_memory_state where owner_id = current_owner;
end;
$$;
revoke all on function public.initialize_user_memory() from public, anon, authenticated;
grant execute on function public.initialize_user_memory() to authenticated;

comment on table public.interview_turns is 'Private episodic memory: original interview questions and user answers.';
comment on table public.user_memory_state is 'Private semantic memory; each item retains status, time and source references.';
comment on table public.profile_snapshots is 'Owner-only in step 1. Future matching must explicitly enforce active authorization.';
comment on table public.ai_jobs is 'Private durable execution state, not an automatic background scheduler.';

commit;
