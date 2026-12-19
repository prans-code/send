-- Run once in your Supabase project: SQL Editor > New query > paste > Run.
-- One table holds every log entry. Row Level Security means each signed-in
-- person can only read and write their own rows.
create table if not exists public.entries (
  id       text primary key,
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind     text not null,          -- climb, hang, train, food, dish, move, me, check, act, hangs, serving
  upd      bigint not null,        -- last change, milliseconds since 1970
  deleted  boolean not null default false,
  body     jsonb not null default '{}'::jsonb
);
create index if not exists entries_user_idx on public.entries(user_id);

alter table public.entries enable row level security;

drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Signed-in users may use the table through the API (rows still limited by the policy above).
grant select, insert, update, delete on public.entries to authenticated;
