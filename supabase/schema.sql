-- Run in your Supabase project: SQL Editor > New query > paste > Run. Safe to run again: it changes no log entries.
-- One table holds every log entry. Row Level Security means each signed-in
-- person can only read and write their own rows, and only invited people can write.
create table if not exists public.entries (
  id       text primary key,       -- the app adds the account to the id, so two people never share one
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind     text not null,          -- climb, hang, train, food, dish, move, me, check, act, hangs, serving, proj, niggle
  upd      bigint not null,        -- last change, milliseconds since 1970
  deleted  boolean not null default false,
  body     jsonb not null default '{}'::jsonb
);
create index if not exists entries_user_idx on public.entries(user_id);
alter table public.entries enable row level security;

-- Who may use Send. Friends who open the invite link (below) are added by themselves; you can also add a Google email by hand.
-- ai = may use the meal photo and the AI climb breakdown.
create table if not exists public.invites (
  email    text primary key,
  ai       boolean not null default false,
  added    timestamptz not null default now()
);
alter table public.invites enable row level security;
-- everyone who already has an account the first time this runs stays in, with the AI on
insert into public.invites (email, ai)
  select lower(email), true from auth.users where email is not null and not exists (select 1 from public.invites)
  on conflict do nothing;

-- the signed-in person's own invitation: 'no', 'yes' or 'ai'
create or replace function public.my_invite() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when i.ai then 'ai' else 'yes' end
    from auth.users u join public.invites i on lower(trim(i.email)) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null order by i.ai desc limit 1), 'no');
$$;

-- The invite link: whoever opens it and signs in with a confirmed email is added to invites, AI off.
-- The secret part is made here, in your database, so it is never in the code.
-- New link (the old one stops working): update public.invite_link set code = default;   No link at all: delete the row.
create table if not exists public.invite_link (
  code     text primary key default replace(gen_random_uuid()::text, '-', '') check (length(code) >= 16)
);
alter table public.invite_link enable row level security;
revoke all on public.invite_link from anon, authenticated;
insert into public.invite_link select where not exists (select 1 from public.invite_link);

create or replace function public.join_send(p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare mail text;
begin
  select lower(u.email) into mail from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null;
  if mail is not null and public.my_invite() = 'no' and exists (select 1 from public.invite_link l where l.code = p_code) then
    insert into public.invites (email) values (mail) on conflict do nothing;
  end if;
  return public.my_invite();
end $$;

-- deletes the signed-in person's account, every entry (they go with the account) and their invitation
create or replace function public.delete_me() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from public.invites i using auth.users u where u.id = auth.uid() and lower(trim(i.email)) = lower(u.email);
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.my_invite(), public.join_send(text), public.delete_me() from public, anon;
grant execute on function public.my_invite(), public.join_send(text), public.delete_me() to authenticated;

-- nobody reaches the invite list through the app, only you in the dashboard
revoke all on public.invites from anon, authenticated;

drop policy if exists "own rows" on public.entries;
create policy "own rows" on public.entries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (select public.my_invite()) <> 'no');

-- Signed-in users may use the table through the API (rows still limited by the policy above).
revoke all on public.entries from anon;
grant select, insert, update, delete on public.entries to authenticated;

-- the link to share, shown as the result
select 'https://send-iota-six.vercel.app/#join=' || code as your_invite_link from public.invite_link;
