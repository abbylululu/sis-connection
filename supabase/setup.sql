-- Run in the Supabase SQL Editor. Dedicated disposable connection-test table.
-- Anyone with the publishable key can read/insert. Do not store sensitive data.
begin;
create table if not exists public.test_messages (
  id bigint generated always as identity primary key,
  content text not null check (char_length(trim(content)) between 1 and 200),
  created_at timestamptz not null default now()
);
alter table public.test_messages enable row level security;
revoke all on table public.test_messages from anon, authenticated;
grant select, insert on table public.test_messages to anon;
grant usage on sequence public.test_messages_id_seq to anon;
drop policy if exists "connection_test_select" on public.test_messages;
create policy "connection_test_select" on public.test_messages for select to anon using (true);
drop policy if exists "connection_test_insert" on public.test_messages;
create policy "connection_test_insert" on public.test_messages for insert to anon with check (true);
commit;
